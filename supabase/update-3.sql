-- JasKar Supply: UPDATE 3 (1v1 codes, Jason's schedule, courts, and "buy once, book many times").
-- Run this in Supabase > SQL Editor. It is SAFE TO RUN MORE THAN ONCE, and it replaces migration_2.sql.
-- The last row of the result is a checklist: every number must be 1 (or more).

-- ============ 1v1 code: created automatically when the owner marks an order as paid ============
alter table public.orders add column if not exists play_code text;
create unique index if not exists orders_play_code_uq on public.orders (play_code);

create or replace function public.set_play_code() returns trigger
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
drop trigger if exists orders_play_code on public.orders;
create trigger orders_play_code before update on public.orders
  for each row execute function public.set_play_code();

-- ============ Jason's schedule: the slots people can book ============
create table if not exists public.slots (
  id uuid primary key default gen_random_uuid(),
  play_date date not null,
  play_time text not null check (play_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  court text not null check (length(trim(court)) > 0),
  created_at timestamptz not null default now(),
  unique (play_date, play_time, court)
);
alter table public.slots enable row level security;
drop policy if exists slots_admin on public.slots;
create policy slots_admin on public.slots for all using (public.is_admin()) with check (public.is_admin());

-- bookings point to a slot and to the order whose 1v1 code was used
alter table public.bookings add column if not exists slot_id uuid references public.slots(id) on delete set null;
alter table public.bookings add column if not exists order_id uuid references public.orders(id) on delete set null;
alter table public.bookings add column if not exists court text not null default '';
drop index if exists public.bookings_slot_uq;
drop index if exists public.bookings_order_uq;      -- a 1v1 code can be used again and again (buy once)
create unique index if not exists bookings_slot_id_uq on public.bookings (slot_id) where status <> 'cancelled';   -- a slot can be booked once

-- ============ what visitors can see: only OPEN future slots ============
create or replace function public.open_slots()
returns table (slot_id uuid, play_date date, play_time text, court text)
language sql security definer stable set search_path = public as $$
  select s.id, s.play_date, s.play_time, s.court
  from public.slots s
  where (s.play_date + s.play_time::time) > (now() at time zone 'Africa/Kigali')
    and not exists (select 1 from public.bookings b where b.slot_id = s.id and b.status <> 'cancelled')
  order by s.play_date, s.play_time, s.court;
$$;

-- ============ booking: needs the member's own 1v1 code (from a paid order). No need to buy again. ============
drop function if exists public.book_slot(date, text);
drop function if exists public.taken_slots(date);
create or replace function public.book_slot(p_code text, p_slot uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); o record; s record; bid uuid;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  select * into o from public.orders where play_code = upper(trim(p_code)) and user_id = uid and status = 'paid';
  if not found then raise exception 'INVALID_CODE'; end if;
  -- one upcoming 1v1 at a time, so nobody blocks all of Jason's slots
  if exists (select 1 from public.bookings b where b.user_id = uid and b.status <> 'cancelled'
             and (b.play_date + b.play_time::time) > (now() at time zone 'Africa/Kigali')) then
    raise exception 'ALREADY_BOOKED';
  end if;
  select * into s from public.slots where id = p_slot;
  if not found then raise exception 'SLOT_NOT_FOUND'; end if;
  if (s.play_date + s.play_time::time) <= (now() at time zone 'Africa/Kigali') then raise exception 'PAST_SLOT'; end if;
  insert into public.bookings (user_id, name, play_date, play_time, court, slot_id, order_id)
  values (uid, coalesce((select full_name from public.profiles where id = uid), ''), s.play_date, s.play_time, s.court, s.id, o.id)
  returning id into bid;
  return bid;
exception when unique_violation then
  raise exception 'SLOT_TAKEN';
end $$;

revoke all on function public.book_slot(text, uuid) from public, anon;
grant execute on function public.book_slot(text, uuid) to authenticated;
grant execute on function public.open_slots() to anon, authenticated;

-- orders already marked paid get their 1v1 code now
update public.orders set status = status where status = 'paid' and play_code is null;

-- make everything visible to the website right away
notify pgrst, 'reload schema';

-- checklist (each number must be 1 or more)
select
  (select count(*) from information_schema.tables  where table_schema='public' and table_name='slots')                         as slots_table,
  (select count(*) from information_schema.columns where table_schema='public' and table_name='orders' and column_name='play_code') as play_code_column,
  (select count(*) from information_schema.routines where routine_schema='public' and routine_name='open_slots')               as open_slots_function,
  (select count(*) from information_schema.routines where routine_schema='public' and routine_name='book_slot')               as book_slot_function,
  (select count(*) from public.orders where status='paid' and play_code is not null)                                          as paid_orders_with_code;
