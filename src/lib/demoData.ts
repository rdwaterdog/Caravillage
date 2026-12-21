import { addDays, today, weekStart } from './dates';
import type { GroupData, Ride, RideCar } from './types';

/** Made-up families so the app can be tried before Supabase is set up. */
export function makeDemoData(): { data: GroupData; meId: string } {
  const mon = weekStart(today());
  const g = 'g1';
  const fam = (id: string, name: string, color: string) => ({ id, group_id: g, name, color });
  const adult = (id: string, family_id: string, name: string) => ({ id, family_id, name, phone: null, user_id: null });
  const kid = (id: string, family_id: string, name: string) => ({ id, family_id, name });

  const base = (o: Partial<Ride> & Pick<Ride, 'id' | 'title' | 'kind' | 'date'>): Ride => ({
    group_id: g,
    dropoff_time: null,
    dropoff_location: '',
    dropoff_driver_id: null,
    pickup_time: null,
    pickup_location: '',
    pickup_driver_id: null,
    notes_drivers: '',
    notes_passengers: '',
    passenger_ids: [],
    created_by: 'a1',
    ...o,
  });

  const rides: Ride[] = [];
  // Four past weeks of school runs, so the fair share report has history.
  // The Nguyens (a5, a6) have driven less than their share.
  const pastDrop = ['a1', 'a3', 'a2', 'a4', 'a1'];
  const pastPick = ['a2', 'a4', 'a3', 'a1', 'a5'];
  for (let w = 4; w >= 1; w--) {
    for (let i = 0; i < 5; i++) {
      rides.push(
        base({
          id: `past-${w}-${i}`,
          title: 'School run',
          kind: 'school',
          date: addDays(mon, i - 7 * w),
          dropoff_time: '07:40',
          dropoff_location: 'Lincoln Elementary, front loop',
          dropoff_driver_id: pastDrop[(i + w) % 5],
          dropoff_seats: 4,
          pickup_time: '15:10',
          pickup_location: 'Lincoln Elementary, side lot',
          pickup_driver_id: pastPick[(i + w) % 5],
          pickup_seats: 4,
          passenger_ids: ['k1', 'k3', 'k5'],
        }),
      );
    }
  }
  for (let i = 0; i < 5; i++) {
    const d = addDays(mon, i);
    rides.push(
      base({
        id: `school-${i}`,
        title: 'School run',
        kind: 'school',
        date: d,
        dropoff_time: '07:40',
        dropoff_location: 'Lincoln Elementary, front loop',
        dropoff_driver_id: ['a1', 'a3', 'a5', 'a1', 'a3'][i],
        pickup_time: '15:10',
        pickup_location: 'Lincoln Elementary, side lot',
        pickup_driver_id: i === 3 ? null : ['a2', 'a4', 'a6', 'a2', 'a4'][i],
        dropoff_seats: 4,
        pickup_seats: 4,
        passenger_ids: ['k1', 'k3', 'k5'],
        notes_drivers: 'Kids sit in the back. Mia needs a booster.',
      }),
    );
  }
  rides.push(
    base({
      id: 'vb-1',
      title: 'Volleyball practice',
      kind: 'sports',
      date: addDays(mon, 1),
      dropoff_time: '17:30',
      dropoff_location: 'Westside Rec Center, Gym B',
      dropoff_driver_id: 'a4',
      pickup_time: '19:00',
      pickup_location: 'Westside Rec Center, Gym B',
      pickup_driver_id: null,
      passenger_ids: ['k2', 'k4'],
      notes_passengers: 'Bring knee pads and a water bottle.',
    }),
    base({
      id: 'bb-1',
      title: 'Basketball game',
      kind: 'sports',
      date: addDays(mon, 3),
      dropoff_time: '18:00',
      dropoff_location: 'Jefferson Middle School',
      dropoff_driver_id: 'a6',
      dropoff_seats: 3,
      pickup_time: '20:00',
      pickup_location: 'Jefferson Middle School',
      pickup_driver_id: 'a1',
      pickup_seats: 3,
      passenger_ids: ['k2', 'k6', 'k1', 'k3', 'k4'],
      notes_drivers: 'Park by the north doors. Game might run late.',
    }),
    base({
      id: 'sleep-1',
      title: 'Sleepover at the Garcias',
      kind: 'sleepover',
      date: addDays(mon, 4),
      dropoff_time: '18:30',
      dropoff_location: '14 Maple Court',
      dropoff_driver_id: 'a2',
      pickup_time: null,
      passenger_ids: ['k1', 'k5'],
      notes_passengers: 'Sleeping bag, pillow, toothbrush.',
    }),
    base({
      id: 'sleep-1b',
      title: 'Pick up from sleepover',
      kind: 'sleepover',
      date: addDays(mon, 5),
      pickup_time: '10:00',
      pickup_location: '14 Maple Court',
      pickup_driver_id: null,
      passenger_ids: ['k1', 'k5'],
    }),
  );

  // Basketball pick up needs two cars: Luis takes Sofia and Diego.
  const cars: RideCar[] = [{ id: 'car-1', ride_id: 'bb-1', leg: 'pickup', driver_id: 'a3', seats: 3, kid_ids: ['k3', 'k4'] }];

  const data: GroupData = {
    group: { id: g, name: 'Lincoln Carpool Crew', invite_code: 'DEMO42', plan: 'tester' },
    families: [fam('f1', 'Walker', '#0F766E'), fam('f2', 'Garcia', '#2563EB'), fam('f3', 'Nguyen', '#C2410C')],
    adults: [
      adult('a1', 'f1', 'John Walker'),
      adult('a2', 'f1', 'Amy Walker'),
      adult('a3', 'f2', 'Luis Garcia'),
      adult('a4', 'f2', 'Rosa Garcia'),
      adult('a5', 'f3', 'Tom Nguyen'),
      adult('a6', 'f3', 'Lan Nguyen'),
    ],
    kids: [
      { ...kid('k1', 'f1', 'Mia'), user_id: 'demo-k1' }, // Mia has her own phone
      kid('k2', 'f1', 'Jack'),
      kid('k3', 'f2', 'Sofia'),
      kid('k4', 'f2', 'Diego'),
      kid('k5', 'f3', 'Emma'),
      kid('k6', 'f3', 'Leo'),
    ],
    rides,
    events: [],
    cars,
    follows: [],
    contacts: [
      { id: 'c1', family_id: 'f1', name: 'Grandma Walker', phone: '555-0100', email: null, wants_texts: true },
    ],
    alerts: [],
  };
  return { data, meId: 'a1' };
}
