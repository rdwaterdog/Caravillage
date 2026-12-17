import { prettyDate, prettyTime, sortKey } from './dates';
import type { Adult, AlertTrigger, GroupData, Kid, Leg, Ride, RideEventKind } from './types';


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
  const driverFams = allDriverIds(data, ride).map((d) => familyOfAdult(data, d));
  return kidFams.includes(familyId) || driverFams.includes(familyId);
}

export function lastEvent(data: GroupData, rideId: string, leg: Leg) {
  return data.events
    .filter((e) => e.ride_id === rideId && e.leg === leg)
    .sort((a, b) => a.at.localeCompare(b.at))
    .at(-1);
}

// ---------------------------------------------------------------- cars and seats

export const legTime = (ride: Ride, leg: Leg) => (leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time);
export const legPlace = (ride: Ride, leg: Leg) => (leg === 'dropoff' ? ride.dropoff_location : ride.pickup_location);
export const legDriver = (ride: Ride, leg: Leg) => (leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id);
export const legSeats = (ride: Ride, leg: Leg) => (leg === 'dropoff' ? ride.dropoff_seats : ride.pickup_seats) ?? null;

export interface CarView {
  /** 'main' for the leg's main driver, otherwise the extra car's id. */
  id: string;
  isMain: boolean;
  driverId: string | null;
  /** Open seats for riders, null when the driver hasn't said. */
  seats: number | null;
  kids: Kid[];
}

/** Every car on a leg. Riders not placed in an extra car ride with the main driver. */
export function carsFor(data: GroupData, ride: Ride, leg: Leg): CarView[] {
  const riders = kidsOf(data, ride);
  const extras = (data.cars ?? []).filter((c) => c.ride_id === ride.id && c.leg === leg);
  const placed = new Set(extras.flatMap((c) => c.kid_ids));
  return [
    {
      id: 'main',
      isMain: true,
      driverId: legDriver(ride, leg),
      seats: legSeats(ride, leg),
      kids: riders.filter((k) => !placed.has(k.id)),
    },
    ...extras.map((c) => ({
      id: c.id,
      isMain: false,
      driverId: c.driver_id,
      seats: c.seats,
      kids: riders.filter((k) => c.kid_ids.includes(k.id)),
    })),
  ];
}

/** Seats against riders on one leg. short is how many riders have no seat yet. */
export function seatCheck(data: GroupData, ride: Ride, leg: Leg) {
  const cars = carsFor(data, ride, leg);
  const riders = kidsOf(data, ride).length;
  const known = cars.every((c) => c.seats !== null);
  const seats = known ? cars.reduce((n, c) => n + (c.seats ?? 0), 0) : null;
  return {
    cars: cars.length,
    riders,
    /** Total open seats, or null while a driver hasn't said how many. */
    seats,
    short: seats === null ? 0 : Math.max(0, riders - seats),
    overfull: cars.filter((c) => c.seats !== null && c.kids.length > c.seats),
  };
}

/** Everyone driving any car on the ride (or on one leg). */
export function allDriverIds(data: GroupData, ride: Ride, leg?: Leg): string[] {
  const legs: Leg[] = leg ? [leg] : ['dropoff', 'pickup'];
  const ids = legs.flatMap((l) => carsFor(data, ride, l).map((c) => c.driverId));
  return [...new Set(ids.filter((d): d is string => !!d))];
}

/** The car this adult drives on a leg, if any. */
export function carOfDriver(data: GroupData, ride: Ride, leg: Leg, adultId: string | null | undefined) {
  if (!adultId) return undefined;
  return carsFor(data, ride, leg).find((c) => c.driverId === adultId);
}

/**
 * Which kids and drivers an alert is about. A status from one driver on a leg with several cars
 * is only about the kids in that driver's car.
 */
function alertScope(data: GroupData, ride: Ride, trigger?: AlertTrigger) {
  if (trigger?.type === 'status') {
    const cars = carsFor(data, ride, trigger.leg);
    const car = carOfDriver(data, ride, trigger.leg, trigger.byAdultId);
    if (car && cars.length > 1) return { kids: car.kids, drivers: car.driverId ? [car.driverId] : [] };
  }
  return { kids: kidsOf(data, ride), drivers: allDriverIds(data, ride) };
}

const namesOf = (kids: Kid[]) => {
  const names = kids.map((k) => k.name);
  if (names.length === 0) return 'No riders yet';
  if (names.length <= 3) return names.join(', ');
  return `${names.slice(0, 3).join(', ')} +${names.length - 3}`;
};

/**
 * Who should hear about something that happened on a ride:
 * - every adult in a family that has a kid on the ride (parents, automatically)
 * - the drivers of the ride (every car)
 * - adults who follow one of the riding kids or one of the drivers
 * Extra contacts are returned separately (texts, later).
 */
export function recipientsFor(data: GroupData, ride: Ride, trigger?: AlertTrigger) {
  const { kids, drivers } = alertScope(data, ride, trigger);
  const kidFamilies = new Set(kids.map((k) => k.family_id));
  const adultIds = new Set<string>();
  data.adults.filter((a) => kidFamilies.has(a.family_id)).forEach((a) => adultIds.add(a.id));
  drivers.forEach((d) => adultIds.add(d));
  for (const f of data.follows) {
    if (f.target_type === 'kid' && kids.some((k) => k.id === f.target_id)) adultIds.add(f.adult_id);
    if (f.target_type === 'adult' && drivers.includes(f.target_id)) adultIds.add(f.adult_id);
  }
  const contacts = data.contacts.filter((c) => kidFamilies.has(c.family_id));
  // Kids with their own phone hear about their own rides, but not pick up / drop off (they were there).
  const kidIds = trigger && kidsHear(trigger) ? kids.filter((k) => !!k.user_id).map((k) => k.id) : [];
  return { adultIds: [...adultIds], kidIds, contacts };
}

/** Which alerts go to a kid's own phone. */
export function kidsHear(trigger: AlertTrigger): boolean {
  return trigger.type !== 'status' || trigger.kind === 'on_the_way' || trigger.kind === 'arrived';
}

/** The driver of the car a kid rides in on a leg. */
export function driverForKid(data: GroupData, ride: Ride, leg: Leg, kidId: string): string | null {
  return carsFor(data, ride, leg).find((c) => c.kids.some((k) => k.id === kidId))?.driverId ?? null;
}

/** Alert wording for a kid's own phone ("you"). */
export function kidAlertText(data: GroupData, ride: Ride, trigger: AlertTrigger): { title: string; body: string } {
  const when = prettyDate(ride.date);
  switch (trigger.type) {
    case 'ride_created':
      return { title: `New ride: ${ride.title}`, body: `${when}. Open the app to see who's driving.` };
    case 'ride_updated':
      return { title: `Your ride changed: ${ride.title}`, body: `${when}. Check the new times.` };
    case 'driver_assigned': {
      const id = trigger.adultId ?? legDriver(ride, trigger.leg);
      return {
        title: `${adultName(data, id) ?? 'Someone'} is driving you`,
        body: `${legLabel(trigger.leg)} for ${ride.title}, ${when} ${prettyTime(legTime(ride, trigger.leg))}.`,
      };
    }
    case 'status': {
      const driver = adultName(data, trigger.byAdultId ?? legDriver(ride, trigger.leg)) ?? 'Your driver';
      const where = legPlace(ride, trigger.leg);
      if (trigger.kind === 'arrived') {
        return { title: 'Your ride is here!', body: `${driver} is here${where ? ` at ${where}` : ''}. (${ride.title})` };
      }
      const eta = trigger.etaMinutes ? `in about ${trigger.etaMinutes} min` : 'soon';
      return {
        title: `${driver} is on the way`,
        body: `Get ready! They'll be there ${eta}${where ? ` at ${where}` : ''}. (${ride.title})`,
      };
    }
  }
}

export function alertText(data: GroupData, ride: Ride, trigger: AlertTrigger): { title: string; body: string } {
  const kids = namesOf(alertScope(data, ride, trigger).kids);
  const when = prettyDate(ride.date);
  switch (trigger.type) {
    case 'ride_created':
      return { title: `New ride: ${ride.title}`, body: `${when}. Riders: ${kids}.` };
    case 'ride_updated':
      return { title: `Ride changed: ${ride.title}`, body: `${when}. Check the times and drivers.` };
    case 'driver_assigned': {
      const id = trigger.adultId ?? legDriver(ride, trigger.leg);
      const extra = trigger.adultId && trigger.adultId !== legDriver(ride, trigger.leg);
      return {
        title: `${adultName(data, id) ?? 'Someone'} is driving${extra ? ' a second car' : ''}`,
        body: `${legLabel(trigger.leg)} for ${ride.title}, ${when} ${prettyTime(legTime(ride, trigger.leg))}.`,
      };
    }
    case 'status': {
      const where = legPlace(ride, trigger.leg);
      if (trigger.kind === 'on_the_way') {
        const driverId = trigger.byAdultId ?? legDriver(ride, trigger.leg);
        const eta = trigger.etaMinutes ? `in about ${trigger.etaMinutes} min` : 'soon';
        const pickupSpot = trigger.leg === 'pickup' && where ? ` at ${where}` : '';
        return {
          title: `Be ready: ${kids}`,
          body: `${adultName(data, driverId) ?? 'The driver'} is on the way and will be there ${eta}${pickupSpot}. (${ride.title})`,
        };
      }
      if (trigger.kind === 'arrived') {
        const driverId = trigger.byAdultId ?? legDriver(ride, trigger.leg);
        return {
          title: `Ride is here: ${kids}`,
          body: `${adultName(data, driverId) ?? 'The driver'} is here${where ? ` at ${where}` : ''}. (${ride.title})`,
        };
      }
      const verb = trigger.kind === 'picked_up' ? 'Picked up' : 'Dropped off';
      return { title: `${verb}: ${kids}`, body: `${ride.title}${where ? `, ${where}` : ''}.` };
    }
  }
}

export const eventLabel: Record<RideEventKind, string> = {
  on_the_way: 'On the way',
  arrived: 'Driver is here',
  picked_up: 'Picked up',
  dropped_off: 'Dropped off',
};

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
