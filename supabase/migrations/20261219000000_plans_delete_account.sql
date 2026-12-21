-- Caravillage: test-period plans and in-app account deletion.
-- Run in the Supabase SQL editor after the four earlier migrations.

-- ---------- plans ----------
-- Every group made during the test period is a 'tester' group: everything free.
-- Before the paid launch, a later migration changes the default to 'free' so new
-- groups start on the free plan. Groups that are already 'tester' stay that way.
alter table groups add column if not exists plan text not null default 'tester';
alter table groups drop constraint if exists groups_plan_check;
alter table groups add constraint groups_plan_check check (plan in ('tester', 'free', 'pro'));
-- The app can read the plan but never change it: only the dashboard / server (as
-- postgres or service_role) can. Members can still rename their group.
create or replace function lock_group_plan() returns trigger
language plpgsql as $$
begin
  if new.plan is distinct from old.plan and current_user in ('anon', 'authenticated') then
    raise exception 'the plan can only be changed by Caravillage';
  end if;
  return new;
end $$;
drop trigger if exists groups_lock_plan on groups;
create trigger groups_lock_plan before update on groups for each row execute function lock_group_plan();

-- ---------- delete my account ----------
-- Apple and Google both require apps with accounts to offer deletion inside the app.
--
-- A parent: removes them. If nobody else is left in their family, the family goes too,
-- with its kids, kid phones and extra contacts. If that leaves the group with no
-- families, the group and its rides go too. Their sign-in is deleted last.
-- A kid's phone: unlinks it and deletes that phone's sign-in. The kid stays on the
-- family's list, because the parent manages that.
create or replace function delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  me uuid := my_adult_id();
  kid uuid := my_kid_id();
  fam uuid;
  grp uuid;
  kid_users uuid[];
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;

  if me is not null then
    select a.family_id, f.group_id into fam, grp
      from adults a join families f on f.id = a.family_id where a.id = me;
    delete from adults where id = me;
    if not exists (select 1 from adults where family_id = fam) then
      select coalesce(array_agg(user_id), '{}') into kid_users from kids where family_id = fam and user_id is not null;
      delete from families where id = fam;
      delete from auth.users where id = any(kid_users);
    end if;
    if not exists (select 1 from families where group_id = grp) then
      delete from groups where id = grp;
    end if;
  elsif kid is not null then
    update kids set user_id = null where id = kid;
    delete from push_tokens where kid_id = kid;
    delete from alerts where kid_id = kid;
  end if;

  delete from auth.users where id = auth.uid();
end $$;

revoke all on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
