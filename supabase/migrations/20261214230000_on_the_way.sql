-- "On my way" (be ready) events with an optional arrival time.
alter table ride_events drop constraint if exists ride_events_kind_check;
alter table ride_events add constraint ride_events_kind_check check (kind in ('on_the_way','picked_up','dropped_off'));
alter table ride_events add column if not exists eta_minutes int check (eta_minutes between 0 and 240);
