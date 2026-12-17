-- Seats, extra cars per leg, and private calendar feeds.

-- Open seats in the main driver's car for each leg.
alter table rides add column if not exists dropoff_seats int check (dropoff_seats between 0 and 15);
alter table rides add column if not exists pickup_seats int check (pickup_seats between 0 and 15);

-- Extra cars on a leg (big teams). Riders not listed in an extra car ride with the main driver.
create table if not exists ride_cars (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references rides(id) on delete cascade,
  leg text not null check (leg in ('dropoff','pickup')),
  driver_id uuid references adults(id) on delete set null,
  seats int not null default 4 check (seats between 0 and 15),
  kid_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists ride_cars_ride on ride_cars(ride_id);

alter table ride_cars enable row level security;
drop policy if exists "cars: group" on ride_cars;
create policy "cars: group" on ride_cars for all
  using (ride_in_my_group(ride_id)) with check (ride_in_my_group(ride_id));

-- Private calendar feed tokens. Only the owner can read theirs; the calendar
-- function looks them up with the service key.
create table if not exists calendar_feeds (
  adult_id uuid primary key references adults(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now()
);
alter table calendar_feeds enable row level security;
drop policy if exists "calendar: own" on calendar_feeds;
create policy "calendar: own" on calendar_feeds for select using (adult_id = my_adult_id());

-- Returns my feed token, making one the first time.
create or replace function my_calendar_token() returns text
language plpgsql security definer set search_path = public as $$
declare me uuid; t text;
begin
  me := my_adult_id();
  if me is null then return null; end if;
  select token into t from calendar_feeds where adult_id = me;
  if t is null then
    insert into calendar_feeds(adult_id) values (me) returning token into t;
  end if;
  return t;
end $$;

-- Start a new link (if the old one was shared by mistake).
create or replace function reset_my_calendar_token() returns text
language plpgsql security definer set search_path = public as $$
declare me uuid; t text;
begin
  me := my_adult_id();
  if me is null then return null; end if;
  delete from calendar_feeds where adult_id = me;
  insert into calendar_feeds(adult_id) values (me) returning token into t;
  return t;
end $$;
