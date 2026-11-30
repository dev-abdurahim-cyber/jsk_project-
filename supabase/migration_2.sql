-- JasKar Supply: UPDATE 2 (1v1 codes + Jason's schedule + court places)
-- Run this ONCE in Supabase > SQL Editor, AFTER schema.sql.

-- ============ 1v1 code: created automatically when the owner marks an order as paid ============
alter table public.orders add column play_code text unique;

create function public.set_play_code() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.status = 'paid' and new.play_code is null then
    loop
      c := '1V1-' || (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random()*31)::integer, 1), '')
                      from generate_series(1,6));
      exit when not exists (select 1 from public.orders o where o.play_code = c);
    end loop;
    new.play_code := c;
  end if;
  return new;
end $$;
create trigger orders_play_code before update on public.orders
  for each row execute function public.set_play_code();

-- ============ Jason's schedule: the slots people can book ============
create table public.slots (
  id uuid primary key default gen_random_uuid(),
  play_date date not null,
  play_time text not null check (play_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  court text not null check (length(trim(court)) > 0),
  created_at timestamptz not null default now(),
  unique (play_date, play_time, court)
);
alter table public.slots enable row level security;
create policy slots_admin on public.slots for all using (public.is_admin()) with check (public.is_admin());

-- bookings now point to a slot and to the order whose 1v1 code was used
alter table public.bookings
  add column slot_id uuid references public.slots(id) on delete set null,
  add column order_id uuid references public.orders(id) on delete set null,
  add column court text not null default '';
drop index if exists public.bookings_slot_uq;
create unique index bookings_slot_id_uq on public.bookings (slot_id) where status <> 'cancelled';   -- a slot can be booked once
create unique index bookings_order_uq   on public.bookings (order_id) where status <> 'cancelled';  -- a 1v1 code can be used once

-- ============ what visitors can see: only OPEN future slots ============
create function public.open_slots()
returns table (slot_id uuid, play_date date, play_time text, court text)
language sql security definer stable set search_path = public as $$
  select s.id, s.play_date, s.play_time, s.court
  from public.slots s
  where (s.play_date + s.play_time::time) > (now() at time zone 'Africa/Kigali')
    and not exists (select 1 from public.bookings b where b.slot_id = s.id and b.status <> 'cancelled')
  order by s.play_date, s.play_time, s.court;
$$;

-- ============ booking: needs a valid 1v1 code that belongs to the logged-in member ============
drop function if exists public.book_slot(date, text);
drop function if exists public.taken_slots(date);

create function public.book_slot(p_code text, p_slot uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); o record; s record; bid uuid;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  select * into o from public.orders where play_code = upper(trim(p_code)) and user_id = uid and status = 'paid';
  if not found then raise exception 'INVALID_CODE'; end if;
  select * into s from public.slots where id = p_slot;
  if not found then raise exception 'SLOT_NOT_FOUND'; end if;
  if (s.play_date + s.play_time::time) <= (now() at time zone 'Africa/Kigali') then raise exception 'PAST_SLOT'; end if;
  insert into public.bookings (user_id, name, play_date, play_time, court, slot_id, order_id)
  values (uid, coalesce((select full_name from public.profiles where id = uid), ''), s.play_date, s.play_time, s.court, s.id, o.id)
  returning id into bid;
  return bid;
exception when unique_violation then
  if exists (select 1 from public.bookings where slot_id = p_slot and status <> 'cancelled') then
    raise exception 'SLOT_TAKEN';
  else
    raise exception 'CODE_USED';
  end if;
end $$;

revoke all on function public.book_slot(text, uuid) from public, anon;
grant execute on function public.book_slot(text, uuid) to authenticated;
grant execute on function public.open_slots() to anon, authenticated;

-- orders that were already marked paid get their 1v1 code now
update public.orders set status = status where status = 'paid' and play_code is null;

-- make the new tables visible to the website right away
notify pgrst, 'reload schema';
