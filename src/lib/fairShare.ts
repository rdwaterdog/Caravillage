import { addDays, today } from './dates';
import { carsFor } from './logic';
import type { GroupData, Leg } from './types';

export type SharePeriod = '30' | '90' | 'school';

export function periodStart(p: SharePeriod, now = today()): string {
  if (p === '30') return addDays(now, -30);
  if (p === '90') return addDays(now, -90);
  // School year starts August 1.
  const [y, m] = now.split('-').map(Number);
  return `${m >= 8 ? y : y - 1}-08-01`;
}

export interface FamilyShare {
  familyId: string;
  name: string;
  color: string;
  /** Trips (one car, one leg) this family's adults drove. */
  driven: number;
  /** Trips this family "owes": each trip is split between the families whose kids rode in that car. */
  fair: number;
  /** driven - fair: positive is ahead, negative is behind. */
  balance: number;
  /** Trips this family has signed up to drive from tomorrow on. */
  upcoming: number;
  adults: { id: string; name: string; driven: number }[];
}

/**
 * Who has done their share of the driving between `from` and today.
 * A trip is one car on one leg. Each trip is shared out between the families whose
 * kids were in that car, so a family with two riders owes more than a family with one.
 */
export function fairShare(data: GroupData, from: string, to = today()) {
  const fams = new Map<string, FamilyShare>(
    data.families.map((f) => [
      f.id,
      { familyId: f.id, name: f.name, color: f.color, driven: 0, fair: 0, balance: 0, upcoming: 0, adults: [] },
    ]),
  );
  const adultDriven = new Map<string, number>();
  const famOfAdult = (id: string) => data.adults.find((a) => a.id === id)?.family_id;
  let trips = 0;
  let openSoon = 0;
  const soonEnd = addDays(to, 14);

  for (const ride of data.rides) {
    for (const leg of ['dropoff', 'pickup'] as Leg[]) {
      if (!(leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time)) continue;
      const cars = carsFor(data, ride, leg);
      if (ride.date > to) {
        for (const c of cars) {
          const f = c.driverId ? fams.get(famOfAdult(c.driverId) ?? '') : undefined;
          if (f) f.upcoming += 1;
        }
        if (ride.date <= soonEnd && !cars[0].driverId) openSoon += 1;
        continue;
      }
      if (ride.date < from) continue;
      for (const c of cars) {
        if (!c.driverId) continue;
        trips += 1;
        const f = fams.get(famOfAdult(c.driverId) ?? '');
        if (f) f.driven += 1;
        adultDriven.set(c.driverId, (adultDriven.get(c.driverId) ?? 0) + 1);
        if (!c.kids.length) continue;
        for (const k of c.kids) {
          const kf = fams.get(k.family_id);
          if (kf) kf.fair += 1 / c.kids.length;
        }
      }
    }
  }

  const families = [...fams.values()].map((f) => ({
    ...f,
    fair: Math.round(f.fair * 10) / 10,
    balance: Math.round((f.driven - f.fair) * 10) / 10,
    adults: data.adults
      .filter((a) => a.family_id === f.familyId)
      .map((a) => ({ id: a.id, name: a.name, driven: adultDriven.get(a.id) ?? 0 }))
      .sort((a, b) => b.driven - a.driven),
  }));
  families.sort((a, b) => a.balance - b.balance);
  return { families, trips, openSoon };
}
