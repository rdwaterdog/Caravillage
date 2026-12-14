-- Caravillage v1 schema
create extension if not exists pgcrypto;

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_at timestamptz not null default now()
);

create table families (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  color text not null default '#0F766E',
  created_at timestamptz not null default now()
);

create table adults (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  name text not null,
  phone text,
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table kids (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table rides (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  title text not null,
  kind text not null default 'other' check (kind in ('school','sports','sleepover','other')),
  date date not null,
  dropoff_time text,
  dropoff_location text not null default '',
  dropoff_driver_id uuid references adults(id) on delete set null,
  pickup_time text,
  pickup_location text not null default '',
  pickup_driver_id uuid references adults(id) on delete set null,
  notes_drivers text not null default '',
  notes_passengers text not null default '',
  created_by uuid references adults(id) on delete set null,
  created_at timestamptz not null default now()
);
create index rides_group_date on rides(group_id, date);

create table ride_passengers (
  ride_id uuid not null references rides(id) on delete cascade,
  kid_id uuid not null references kids(id) on delete cascade,
  primary key (ride_id, kid_id)
);

create table ride_events (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references rides(id) on delete cascade,
  leg text not null check (leg in ('dropoff','pickup')),
  kind text not null check (kind in ('picked_up','dropped_off')),
  by_adult_id uuid references adults(id) on delete set null,
  at timestamptz not null default now()
);

create table follows (
  id uuid primary key default gen_random_uuid(),
  adult_id uuid not null references adults(id) on delete cascade,
  target_type text not null check (target_type in ('kid','adult')),
  target_id uuid not null,
  unique (adult_id, target_type, target_id)
);

create table extra_contacts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  wants_texts boolean not null default true
);

create table push_tokens (
  token text primary key,
  adult_id uuid not null references adults(id) on delete cascade,
  updated_at timestamptz not null default now()
);

create table alerts (
  id uuid primary key default gen_random_uuid(),
  adult_id uuid not null references adults(id) on delete cascade,
  ride_id uuid references rides(id) on delete cascade,
  title text not null,
  body text not null,
  at timestamptz not null default now()
);
create index alerts_adult_at on alerts(adult_id, at desc);

-- ---------- helpers ----------
create or replace function my_adult_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from adults where user_id = auth.uid() limit 1
$$;

create or replace function my_group_id() returns uuid
language sql stable security definer set search_path = public as $$
  select f.group_id from adults a join families f on f.id = a.family_id
  where a.user_id = auth.uid() limit 1
$$;

create or replace function family_in_my_group(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from families where id = fid and group_id = my_group_id())
$$;

create or replace function ride_in_my_group(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from rides where id = rid and group_id = my_group_id())
$$;

create or replace function adult_in_my_group(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from adults a join families f on f.id = a.family_id
                 where a.id = aid and f.group_id = my_group_id())
$$;

-- Start a new group: creates the group, your family and you.
create or replace function create_group(group_name text, family_name text, adult_name text, family_color text default '#0F766E')
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid; f uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if my_adult_id() is not null then raise exception 'already in a group'; end if;
  insert into groups(name) values (group_name) returning id into g;
  insert into families(group_id, name, color) values (g, family_name, family_color) returning id into f;
  insert into adults(family_id, name, user_id) values (f, adult_name, auth.uid());
  return g;
end $$;

-- Join with an invite code. Pass existing_family_id to join a family that's already listed,
-- or family_name to start a new family.
create or replace function join_group(code text, adult_name text, existing_family_id uuid default null, family_name text default null, family_color text default '#2563EB')
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid; f uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if my_adult_id() is not null then raise exception 'already in a group'; end if;
  select id into g from groups where invite_code = upper(trim(code));
  if g is null then raise exception 'invite code not found'; end if;
  if existing_family_id is not null then
    select id into f from families where id = existing_family_id and group_id = g;
    if f is null then raise exception 'family not in this group'; end if;
  else
    insert into families(group_id, name, color) values (g, coalesce(family_name, adult_name), family_color) returning id into f;
  end if;
  insert into adults(family_id, name, user_id) values (f, adult_name, auth.uid());
  return g;
end $$;

-- Families listed for a code (so a joining parent can pick theirs).
create or replace function families_for_code(code text)
returns table(id uuid, name text) language sql stable security definer set search_path = public as $$
  select f.id, f.name from families f join groups g on g.id = f.group_id
  where g.invite_code = upper(trim(code)) order by f.name
$$;

-- ---------- row level security ----------
alter table groups enable row level security;
alter table families enable row level security;
alter table adults enable row level security;
alter table kids enable row level security;
alter table rides enable row level security;
alter table ride_passengers enable row level security;
alter table ride_events enable row level security;
alter table follows enable row level security;
alter table extra_contacts enable row level security;
alter table push_tokens enable row level security;
alter table alerts enable row level security;

create policy "group: read own" on groups for select using (id = my_group_id());
create policy "group: rename own" on groups for update using (id = my_group_id());

create policy "families: group" on families for all
  using (group_id = my_group_id()) with check (group_id = my_group_id());

create policy "adults: group" on adults for all
  using (family_in_my_group(family_id)) with check (family_in_my_group(family_id));

create policy "kids: group" on kids for all
  using (family_in_my_group(family_id)) with check (family_in_my_group(family_id));

create policy "rides: group" on rides for all
  using (group_id = my_group_id()) with check (group_id = my_group_id());

create policy "passengers: group" on ride_passengers for all
  using (ride_in_my_group(ride_id)) with check (ride_in_my_group(ride_id));

create policy "events: group" on ride_events for all
  using (ride_in_my_group(ride_id)) with check (ride_in_my_group(ride_id));

create policy "follows: group read" on follows for select using (adult_in_my_group(adult_id));
create policy "follows: own write" on follows for all
  using (adult_id = my_adult_id()) with check (adult_id = my_adult_id());

create policy "contacts: group" on extra_contacts for all
  using (family_in_my_group(family_id)) with check (family_in_my_group(family_id));

create policy "push: own" on push_tokens for all
  using (adult_id = my_adult_id()) with check (adult_id = my_adult_id());

create policy "alerts: own" on alerts for select using (adult_id = my_adult_id());
create policy "alerts: own delete" on alerts for delete using (adult_id = my_adult_id());
