-- Kid accounts: a kid's own phone can see their rides and get alerts, but can't change anything.
-- A parent makes a one-time code for their kid; the kid's phone signs in anonymously and claims it.
-- Needs "Allow anonymous sign-ins" turned on in Supabase (Authentication > Sign In / Providers).

-- "I'm here" from the driver.
alter table ride_events drop constraint if exists ride_events_kind_check;
alter table ride_events add constraint ride_events_kind_check
  check (kind in ('on_the_way','arrived','picked_up','dropped_off'));

-- A kid's phone login.
alter table kids add column if not exists user_id uuid unique references auth.users(id) on delete set null;

-- Alerts and push tokens can belong to an adult or a kid.
alter table alerts alter column adult_id drop not null;
alter table alerts add column if not exists kid_id uuid references kids(id) on delete cascade;
alter table alerts drop constraint if exists alerts_owner_check;
alter table alerts add constraint alerts_owner_check check ((adult_id is null) <> (kid_id is null));
create index if not exists alerts_kid_at on alerts(kid_id, at desc);

alter table push_tokens alter column adult_id drop not null;
alter table push_tokens add column if not exists kid_id uuid references kids(id) on delete cascade;
alter table push_tokens drop constraint if exists push_tokens_owner_check;
alter table push_tokens add constraint push_tokens_owner_check check ((adult_id is null) <> (kid_id is null));

-- One-time codes a parent makes to set up a kid's phone.
create table if not exists kid_login_codes (
  code text primary key,
  kid_id uuid not null references kids(id) on delete cascade,
  made_by uuid references adults(id) on delete set null,
  expires_at timestamptz not null default now() + interval '24 hours'
);
alter table kid_login_codes enable row level security;
-- No policies: only the functions below touch it.

-- ---------- helpers ----------
create or replace function my_kid_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from kids where user_id = auth.uid() limit 1
$$;

create or replace function kid_group_id() returns uuid
language sql stable security definer set search_path = public as $$
  select f.group_id from kids k join families f on f.id = k.family_id
  where k.user_id = auth.uid() limit 1
$$;

-- Does the signed-in kid ride on this ride?
create or replace function kid_rides(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ride_passengers where ride_id = rid and kid_id = my_kid_id())
$$;

-- A parent makes a code for one of their own kids. Valid 24 hours, one use.
create or replace function make_kid_login_code(kid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid; fam uuid; c text;
begin
  me := my_adult_id();
  if me is null then raise exception 'not signed in as a parent'; end if;
  select family_id into fam from kids where id = kid;
  if fam is null or fam <> (select family_id from adults where id = me) then
    raise exception 'you can only set up your own kids';
  end if;
  delete from kid_login_codes where kid_id = kid or expires_at < now();
  loop
    c := upper(substr(md5(random()::text), 1, 6));
    exit when not exists (select 1 from kid_login_codes where code = c);
  end loop;
  insert into kid_login_codes(code, kid_id, made_by) values (c, kid, me);
  return c;
end $$;

-- The kid's phone (signed in anonymously) claims a code and becomes that kid.
create or replace function claim_kid_login_code(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare k uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if my_adult_id() is not null then raise exception 'this phone is signed in as a parent'; end if;
  if my_kid_id() is not null then raise exception 'this phone is already set up for a kid'; end if;
  select kid_id into k from kid_login_codes c where c.code = upper(trim(claim_kid_login_code.code)) and c.expires_at > now();
  if k is null then raise exception 'that code did not work. Ask your parent for a new one.'; end if;
  delete from kid_login_codes c where c.code = upper(trim(claim_kid_login_code.code));
  -- A new phone replaces the old one.
  update kids set user_id = auth.uid() where id = k;
  delete from push_tokens where kid_id = k;
  return k;
end $$;

-- A parent turns off their kid's phone.
create or replace function unlink_kid_phone(kid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from kids k join adults a on a.family_id = k.family_id
                 where k.id = kid and a.id = my_adult_id()) then
    raise exception 'you can only change your own kids';
  end if;
  update kids set user_id = null where id = kid;
  delete from push_tokens where kid_id = kid;
end $$;

-- Kids can't start or join a group as a parent.
create or replace function create_group(group_name text, family_name text, adult_name text, family_color text default '#0F766E')
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid; f uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if my_adult_id() is not null then raise exception 'already in a group'; end if;
  if my_kid_id() is not null then raise exception 'this phone is set up for a kid'; end if;
  insert into groups(name) values (group_name) returning id into g;
  insert into families(group_id, name, color) values (g, family_name, family_color) returning id into f;
  insert into adults(family_id, name, user_id) values (f, adult_name, auth.uid());
  return g;
end $$;

create or replace function join_group(code text, adult_name text, existing_family_id uuid default null, family_name text default null, family_color text default '#2563EB')
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid; f uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if my_adult_id() is not null then raise exception 'already in a group'; end if;
  if my_kid_id() is not null then raise exception 'this phone is set up for a kid'; end if;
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

-- ---------- read-only access for kids ----------
-- Every existing write policy checks my_group_id(), which is only set for parents,
-- so kids get these read policies and nothing else.
drop policy if exists "group: kid read" on groups;
create policy "group: kid read" on groups for select using (id = kid_group_id());

drop policy if exists "families: kid read" on families;
create policy "families: kid read" on families for select using (group_id = kid_group_id());

drop policy if exists "adults: kid read" on adults;
create policy "adults: kid read" on adults for select
  using (exists (select 1 from families f where f.id = family_id and f.group_id = kid_group_id()));

drop policy if exists "kids: kid read" on kids;
create policy "kids: kid read" on kids for select
  using (exists (select 1 from families f where f.id = family_id and f.group_id = kid_group_id()));

-- Kids only see rides they're on.
drop policy if exists "rides: kid read" on rides;
create policy "rides: kid read" on rides for select using (kid_rides(id));

drop policy if exists "passengers: kid read" on ride_passengers;
create policy "passengers: kid read" on ride_passengers for select using (kid_rides(ride_id));

drop policy if exists "events: kid read" on ride_events;
create policy "events: kid read" on ride_events for select using (kid_rides(ride_id));

drop policy if exists "cars: kid read" on ride_cars;
create policy "cars: kid read" on ride_cars for select using (kid_rides(ride_id));

drop policy if exists "alerts: own" on alerts;
create policy "alerts: own" on alerts for select using (adult_id = my_adult_id() or kid_id = my_kid_id());
drop policy if exists "alerts: own delete" on alerts;
create policy "alerts: own delete" on alerts for delete using (adult_id = my_adult_id() or kid_id = my_kid_id());

drop policy if exists "push: own" on push_tokens;
create policy "push: own" on push_tokens for all
  using (adult_id = my_adult_id() or kid_id = my_kid_id())
  with check (
    (adult_id = my_adult_id() and kid_id is null) or (kid_id = my_kid_id() and adult_id is null)
  );
