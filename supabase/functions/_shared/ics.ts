// Builds iCalendar (.ics) text for rides. Plain TypeScript with no imports, so both the app
// and the `calendar` Supabase function (Deno) use the same code.

type Leg = 'dropoff' | 'pickup';

export interface IcsRide {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  dropoff_time: string | null;
  dropoff_location: string;
  dropoff_driver_id: string | null;
  dropoff_seats?: number | null;
  pickup_time: string | null;
  pickup_location: string;
  pickup_driver_id: string | null;
  pickup_seats?: number | null;
  notes_drivers: string;
  notes_passengers: string;
  passenger_ids: string[];
}
export interface IcsPerson {
  id: string;
  name: string;
  family_id: string;
}
export interface IcsCar {
  ride_id: string;
  leg: Leg;
  driver_id: string | null;
  kid_ids: string[];
}
export interface IcsInput {
  calendarName: string;
  rides: IcsRide[];
  adults: IcsPerson[];
  kids: IcsPerson[];
  cars: IcsCar[];
  /** Whose calendar this is: titles say "You drive" for this family's adults. */
  familyId: string | null;
  /** 'family': only rides my kids ride or my family drives. 'group': everything. */
  scope: 'family' | 'group';
  /** Minutes each leg blocks in the calendar. */
  minutes?: number;
}

const LABEL: Record<Leg, string> = { dropoff: 'drop off', pickup: 'pick up' };

function esc(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Lines longer than 75 bytes are folded as the iCalendar format requires. */
function fold(line: string) {
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Floating local time, e.g. 20261217T074000 (shown in the phone's own time zone). */
function stamp(date: string, hhmm: string, plusMinutes = 0) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, h, mi + plusMinutes));
  return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`;
}

function utcNow() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

export function buildIcs(input: IcsInput): string {
  const { rides, adults, kids, cars, familyId, scope } = input;
  const minutes = input.minutes ?? 30;
  const adultName = (id: string | null) => adults.find((a) => a.id === id)?.name ?? null;
  const familyAdults = new Set(adults.filter((a) => a.family_id === familyId).map((a) => a.id));
  const now = utcNow();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Caravillage//Carpool//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(input.calendarName)}`,
    'X-PUBLISHED-TTL:PT1H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
  ];

  for (const r of rides) {
    const riders = r.passenger_ids.map((id) => kids.find((k) => k.id === id)).filter((k): k is IcsPerson => !!k);
    for (const leg of ['dropoff', 'pickup'] as Leg[]) {
      const time = leg === 'dropoff' ? r.dropoff_time : r.pickup_time;
      if (!time) continue;
      const where = leg === 'dropoff' ? r.dropoff_location : r.pickup_location;
      const extra = cars.filter((c) => c.ride_id === r.id && c.leg === leg);
      const placed = new Set(extra.flatMap((c) => c.kid_ids));
      const carList = [
        { driver: leg === 'dropoff' ? r.dropoff_driver_id : r.pickup_driver_id, kids: riders.filter((k) => !placed.has(k.id)) },
        ...extra.map((c) => ({ driver: c.driver_id, kids: riders.filter((k) => c.kid_ids.includes(k.id)) })),
      ];
      const myCar = carList.find((c) => c.driver && familyAdults.has(c.driver));
      const myKids = riders.filter((k) => k.family_id === familyId);
      if (scope === 'family' && !myCar && !myKids.length) continue;

      let summary: string;
      if (myCar) {
        const who = adultName(myCar.driver);
        const names = myCar.kids.map((k) => k.name).join(', ');
        summary = `🚗 ${who} drives: ${r.title} ${LABEL[leg]}${names ? ` (${names})` : ''}`;
      } else if (myKids.length && scope === 'family') {
        const car = carList.find((c) => c.kids.some((k) => k.family_id === familyId)) ?? carList[0];
        const who = adultName(car.driver);
        summary = `${myKids.map((k) => k.name).join(' & ')}: ${r.title} ${LABEL[leg]}, ${who ? `${who} drives` : 'needs a driver!'}`;
      } else {
        const drivers = carList.map((c) => adultName(c.driver)).filter(Boolean);
        summary = `${r.title} ${LABEL[leg]}: ${drivers.length ? drivers.join(' + ') : 'needs a driver!'}`;
      }

      const desc: string[] = [];
      carList.forEach((c) => {
        desc.push(`${adultName(c.driver) ?? 'Needs a driver'}: ${c.kids.map((k) => k.name).join(', ') || 'no riders'}`);
      });
      if (r.notes_drivers) desc.push('', `Notes for drivers: ${r.notes_drivers}`);
      if (r.notes_passengers) desc.push('', `Notes for riders: ${r.notes_passengers}`);
      desc.push('', 'From Caravillage');

      lines.push(
        'BEGIN:VEVENT',
        `UID:${r.id}-${leg}@caravillage`,
        `DTSTAMP:${now}`,
        `DTSTART:${stamp(r.date, time)}`,
        `DTEND:${stamp(r.date, time, minutes)}`,
        `SUMMARY:${esc(summary)}`,
        ...(where ? [`LOCATION:${esc(where)}`] : []),
        `DESCRIPTION:${esc(desc.join('\n'))}`,
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
