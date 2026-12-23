-- Caravillage: hands-free "On my way" / "I'm here" by voice (Siri, CarPlay).
-- Run in the Supabase SQL editor after the five earlier migrations.
--
-- Siri runs without opening the app, so it can't use the app's sign-in. Each driver's
-- iPhone gets a long random key instead. All a key can do is send "On my way" and
-- "I'm here" for rides its owner drives. Only a hash of the key is stored here.
create table if not exists voice_keys (
  key_hash text primary key,
  adult_id uuid not null references adults(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists voice_keys_adult on voice_keys(adult_id);
-- No policies: the app only goes through the two functions below.
alter table voice_keys enable row level security;
revoke all on voice_keys from anon, authenticated;
grant select on voice_keys to service_role;
-- The notify function records the update itself when it comes from Siri.
grant select, insert on ride_events to service_role;

create or replace function create_voice_key() returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := my_adult_id();
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if me is null then raise exception 'only a signed-in parent can use voice updates'; end if;
  insert into voice_keys (key_hash, adult_id) values (encode(sha256(convert_to(k, 'UTF8')), 'hex'), me);
  return k;
end $$;

-- Called when a phone signs out. Knowing the key is what gives the right to remove it.
create or replace function remove_voice_key(voice_key text) returns void
language sql security definer set search_path = public as $$
  delete from voice_keys where key_hash = encode(sha256(convert_to(voice_key, 'UTF8')), 'hex')
$$;

revoke all on function create_voice_key() from public, anon;
grant execute on function create_voice_key() to authenticated;
revoke all on function remove_voice_key(text) from public;
grant execute on function remove_voice_key(text) to anon, authenticated;
