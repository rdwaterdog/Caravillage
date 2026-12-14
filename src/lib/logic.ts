import { prettyDate, prettyTime, sortKey } from './dates';
import type { Adult, AlertTrigger, GroupData, Kid, Leg, Ride } from './types';

export const legLabel = (leg: Leg) => (leg === 'dropoff' ? 'Drop off' : 'Pick up');

export function adultName(data: GroupData, id: string | null): string | null {
  if (!id) return null;
  return data.adults.find((a) => a.id === id)?.name ?? null;
}

export function kidsOf(data: GroupData, ride: Ride): Kid[] {
  return ride.passenger_ids
    .map((id) => data.kids.find((k) => k.id === id))
    .filter((k): k is Kid => !!k);
}

export function kidsLabel(data: GroupData, ride: Ride): string {
  const names = kidsOf(data, ride).map((k) => k.name);
  if (names.length === 0) return 'No riders yet';
  if (names.length <= 3) return names.join(', ');
  return `${names.slice(0, 3).join(', ')} +${names.length - 3}`;
}

export function sortRides(rides: Ride[]): Ride[] {
  return [...rides].sort((a, b) =>
    sortKey(a.date, a.dropoff_time ?? a.pickup_time).localeCompare(sortKey(b.date, b.dropoff_time ?? b.pickup_time)),
  );
}

export function familyOfAdult(data: GroupData, adultId: string | null): string | null {
  if (!adultId) return null;
  return data.adults.find((a) => a.id === adultId)?.family_id ?? null;
}

/** Rides that involve my family: one of our kids rides, or one of our adults drives. */
export function isFamilyRide(data: GroupData, ride: Ride, familyId: string | null): boolean {
  if (!familyId) return false;
  const kidFams = kidsOf(data, ride).map((k) => k.family_id);
  const driverFams = [ride.dropoff_driver_id, ride.pickup_driver_id].map((d) => familyOfAdult(data, d));
  return kidFams.includes(familyId) || driverFams.includes(familyId);
}

export function lastEvent(data: GroupData, rideId: string, leg: Leg) {
  return data.events
    .filter((e) => e.ride_id === rideId && e.leg === leg)
    .sort((a, b) => a.at.localeCompare(b.at))
    .at(-1);
}

/**
 * Who should hear about something that happened on a ride:
 * - every adult in a family that has a kid on the ride (parents, automatically)
 * - the drivers of the ride
 * - adults who follow one of the riding kids or one of the drivers
 * Extra contacts are returned separately (texts, later).
 */
export function recipientsFor(data: GroupData, ride: Ride) {
  const kids = kidsOf(data, ride);
  const kidFamilies = new Set(kids.map((k) => k.family_id));
  const drivers = [ride.dropoff_driver_id, ride.pickup_driver_id].filter((d): d is string => !!d);
  const adultIds = new Set<string>();
  data.adults.filter((a) => kidFamilies.has(a.family_id)).forEach((a) => adultIds.add(a.id));
  drivers.forEach((d) => adultIds.add(d));
  for (const f of data.follows) {
    if (f.target_type === 'kid' && kids.some((k) => k.id === f.target_id)) adultIds.add(f.adult_id);
    if (f.target_type === 'adult' && drivers.includes(f.target_id)) adultIds.add(f.adult_id);
  }
  const contacts = data.contacts.filter((c) => kidFamilies.has(c.family_id));
  return { adultIds: [...adultIds], contacts };
}

export function alertText(data: GroupData, ride: Ride, trigger: AlertTrigger): { title: string; body: string } {
  const kids = kidsLabel(data, ride);
  const when = prettyDate(ride.date);
  switch (trigger.type) {
    case 'ride_created':
      return { title: `New ride: ${ride.title}`, body: `${when}. Riders: ${kids}.` };
    case 'ride_updated':
      return { title: `Ride changed: ${ride.title}`, body: `${when}. Check the times and drivers.` };
    case 'driver_assigned': {
      const id = trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id;
      const t = trigger.leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time;
      return {
        title: `${adultName(data, id) ?? 'Someone'} is driving`,
        body: `${legLabel(trigger.leg)} for ${ride.title}, ${when} ${prettyTime(t)}.`,
      };
    }
    case 'status': {
      const where = trigger.leg === 'dropoff' ? ride.dropoff_location : ride.pickup_location;
      if (trigger.kind === 'on_the_way') {
        const driverId = trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id;
        const eta = trigger.etaMinutes ? `in about ${trigger.etaMinutes} min` : 'soon';
        const pickupSpot = trigger.leg === 'pickup' && where ? ` at ${where}` : '';
        return {
          title: `Be ready: ${kids}`,
          body: `${adultName(data, driverId) ?? 'The driver'} is on the way and will be there ${eta}${pickupSpot}. (${ride.title})`,
        };
      }
      const verb = trigger.kind === 'picked_up' ? 'Picked up' : 'Dropped off';
      return { title: `${verb}: ${kids}`, body: `${ride.title}${where ? `, ${where}` : ''}.` };
    }
  }
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join('');
}

export function adultsByFamily(data: GroupData): Record<string, Adult[]> {
  const out: Record<string, Adult[]> = {};
  data.adults.forEach((a) => (out[a.family_id] ??= []).push(a));
  return out;
}
