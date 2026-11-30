-- JasKar Supply: full database setup for Supabase (NEW project). Run once in SQL Editor.
-- Part 1 = shop, accounts, orders, security. Part 2 = everything else (1v1 codes, schedule, events, product options, photos).

-- ################ PART 1 ################

-- ============ TABLES ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  role text not null default 'member' check (role in ('member','admin')),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  tag text not null default '',
  note text not null default '',
  price_rwf integer not null default 0 check (price_rwf >= 0),
  img text not null default 'assets/shorts.png',
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null,
  phone text not null,
  items jsonb not null,
  total_rwf integer not null,
  status text not null default 'pending' check (status in ('pending','paid','cancelled')),
  created_at timestamptz not null default now()
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default '',
  play_date date not null,
  play_time text not null check (play_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  status text not null default 'booked' check (status in ('booked','cancelled')),
  created_at timestamptz not null default now()
);
-- one active booking per date + time (nobody can double-book a slot)
create unique index bookings_slot_uq on public.bookings (play_date, play_time) where status <> 'cancelled';

-- ============ HELPER FUNCTIONS ============
create function public.is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- create a profile row whenever someone registers
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name',''), 80), left(coalesce(new.raw_user_meta_data->>'phone',''), 30));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- place an order: prices are read from the products table here, so nobody can change a price in the browser
create function public.create_order(p_name text, p_phone text, p_items jsonb)
returns table (out_code text, out_total integer)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_total integer := 0;
  v_lines jsonb := '[]'::jsonb;
  it jsonb; pr record; qty integer; sz text; v_code text;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_ORDER'; end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_phone),'') = '' then raise exception 'NAME_PHONE_REQUIRED'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    qty := greatest(1, least(20, coalesce((it->>'qty')::integer, 1)));
    sz := case when it->>'size' in ('S','M','L','XL') then it->>'size' else 'M' end;
    select * into pr from public.products where id = (it->>'product_id')::uuid and active;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    v_total := v_total + pr.price_rwf * qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', pr.id, 'name', pr.name, 'size', sz, 'qty', qty, 'price_rwf', pr.price_rwf));
  end loop;
  loop
    v_code := 'JK-' || (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random()*31)::integer, 1), '')
                         from generate_series(1,6));
    exit when not exists (select 1 from public.orders o where o.code = v_code);
  end loop;
  insert into public.orders (code, user_id, customer_name, phone, items, total_rwf)
  values (v_code, uid, left(trim(p_name),80), left(trim(p_phone),30), v_lines, v_total);
  return query select v_code, v_total;
end $$;

-- book a 1v1 slot: only members who have at least one PAID order (they bought the shorts)
create function public.book_slot(p_date date, p_time text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); bid uuid;
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if not exists (select 1 from public.orders where user_id = uid and status = 'paid') then raise exception 'NO_PAID_ORDER'; end if;
  if p_date < (now() at time zone 'Africa/Kigali')::date then raise exception 'PAST_DATE'; end if;
  insert into public.bookings (user_id, name, play_date, play_time)
  values (uid, coalesce((select full_name from public.profiles where id = uid),''), p_date, p_time)
  returning id into bid;
  return bid;
exception when unique_violation then
  raise exception 'SLOT_TAKEN';
end $$;

-- which times are already booked on a date (so the page can grey them out)
create function public.taken_slots(p_date date) returns text[]
language sql security definer stable set search_path = public as $$
  select coalesce(array_agg(play_time), '{}') from public.bookings where play_date = p_date and status <> 'cancelled';
$$;

-- ============ SECURITY (Row Level Security) ============
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.orders   enable row level security;
alter table public.bookings enable row level security;

create policy profiles_select on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;   -- members can never change their own role

create policy products_select on public.products for select using (active or public.is_admin());
create policy products_insert on public.products for insert with check (public.is_admin());
create policy products_update on public.products for update using (public.is_admin()) with check (public.is_admin());
create policy products_delete on public.products for delete using (public.is_admin());

create policy orders_select on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy orders_update on public.orders for update using (public.is_admin()) with check (public.is_admin());

create policy bookings_select on public.bookings for select using (user_id = auth.uid() or public.is_admin());
create policy bookings_update on public.bookings for update using (public.is_admin()) with check (public.is_admin());

revoke all on function public.create_order(text,text,jsonb) from public, anon;
revoke all on function public.book_slot(date,text) from public, anon;
grant execute on function public.create_order(text,text,jsonb) to authenticated;
grant execute on function public.book_slot(date,text) to authenticated;
grant execute on function public.taken_slots(date) to anon, authenticated;

-- ============ STARTER PRODUCTS (change the prices later in the owner panel) ============
insert into public.products (name, tag, note, price_rwf, img, sort) values
  ('The Foundation Short', 'SIGNATURE', 'Midnight / Heavy mesh', 35000, 'assets/shorts.png', 1),
  ('Court Vision Short',   'NEW',       'Bone / Double layer',   38000, 'assets/shorts.png', 2),
  ('After Hours Short',    '',          'Clay / Performance mesh', 40000, 'assets/shorts.png', 3);


-- ################ PART 2 ################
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

-- ============ PRODUCTS: colour and sizes the owner can set ============
alter table public.products add column if not exists colour text not null default '';
alter table public.products add column if not exists sizes text not null default 'S,M,L,XL';

-- placing an order now checks the size against the sizes set for that product
create or replace function public.create_order(p_name text, p_phone text, p_items jsonb)
returns table (out_code text, out_total integer)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_total integer := 0;
  v_lines jsonb := '[]'::jsonb;
  it jsonb; pr record; qty integer; sz text; v_code text; allowed text[];
begin
  if uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'EMPTY_ORDER'; end if;
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_phone),'') = '' then raise exception 'NAME_PHONE_REQUIRED'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    qty := greatest(1, least(20, coalesce((it->>'qty')::integer, 1)));
    select * into pr from public.products where id = (it->>'product_id')::uuid and active;
    if not found then raise exception 'PRODUCT_NOT_FOUND'; end if;
    -- the size must be one of the sizes the owner set for this product
    allowed := string_to_array(replace(upper(pr.sizes), ' ', ''), ',');
    if coalesce(array_length(allowed, 1), 0) = 0 then
      sz := 'ONE SIZE';
    else
      sz := upper(trim(coalesce(it->>'size', '')));
      if sz = '' then sz := allowed[1]; end if;
      if not (sz = any (allowed)) then raise exception 'BAD_SIZE'; end if;
    end if;
    v_total := v_total + pr.price_rwf * qty;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', pr.id, 'name', pr.name, 'size', sz, 'qty', qty, 'price_rwf', pr.price_rwf));
  end loop;
  loop
    v_code := 'JK-' || (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random()*31)::integer, 1), '')
                         from generate_series(1,6));
    exit when not exists (select 1 from public.orders o where o.code = v_code);
  end loop;
  insert into public.orders (code, user_id, customer_name, phone, items, total_rwf)
  values (v_code, uid, left(trim(p_name),80), left(trim(p_phone),30), v_lines, v_total);
  return query select v_code, v_total;
end $$;
revoke all on function public.create_order(text, text, jsonb) from public, anon;
grant execute on function public.create_order(text, text, jsonb) to authenticated;

-- ============ COMING EVENTS: owner adds them, everyone sees upcoming ones ============
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  event_date date not null,
  event_time text check (event_time is null or event_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  place text not null default '',
  details text not null default '',
  created_at timestamptz not null default now()
);
alter table public.events enable row level security;
drop policy if exists events_read on public.events;
drop policy if exists events_admin on public.events;
create policy events_read on public.events for select
  using (event_date >= (now() at time zone 'Africa/Kigali')::date or public.is_admin());
create policy events_admin on public.events for all using (public.is_admin()) with check (public.is_admin());

-- ============ PRODUCT PHOTOS: a public storage bucket only the owner can upload to ============
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true)
      on conflict (id) do update set public = true;
    begin
      update storage.buckets set file_size_limit = 3145728,
        allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'product-images';
    exception when others then null;
    end;
    drop policy if exists "jaskar product images read" on storage.objects;
    drop policy if exists "jaskar product images insert" on storage.objects;
    drop policy if exists "jaskar product images update" on storage.objects;
    drop policy if exists "jaskar product images delete" on storage.objects;
    create policy "jaskar product images read" on storage.objects for select using (bucket_id = 'product-images');
    create policy "jaskar product images insert" on storage.objects for insert with check (bucket_id = 'product-images' and public.is_admin());
    create policy "jaskar product images update" on storage.objects for update using (bucket_id = 'product-images' and public.is_admin());
    create policy "jaskar product images delete" on storage.objects for delete using (bucket_id = 'product-images' and public.is_admin());
  end if;
end $$;

-- orders already marked paid get their 1v1 code now
update public.orders set status = status where status = 'paid' and play_code is null;

-- make everything visible to the website right away
notify pgrst, 'reload schema';

-- checklist (each number must be 1 or more)
select
  (select count(*) from information_schema.tables  where table_schema='public' and table_name='slots')                           as slots_table,
  (select count(*) from information_schema.columns where table_schema='public' and table_name='orders' and column_name='play_code') as play_code_column,
  (select count(*) from information_schema.routines where routine_schema='public' and routine_name='open_slots')                 as open_slots_function,
  (select count(*) from information_schema.tables  where table_schema='public' and table_name='events')                          as events_table,
  (select count(*) from information_schema.columns where table_schema='public' and table_name='products' and column_name='sizes') as product_sizes_column,
  (select count(*) from storage.buckets where id = 'product-images')                                                             as photo_bucket,
  (select count(*) from public.orders where status='paid' and play_code is not null)                                             as paid_orders_with_code;
