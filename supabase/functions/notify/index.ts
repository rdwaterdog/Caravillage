// Supabase Edge Function: works out who should hear about a ride event,
// saves an alert for each of them, and sends Expo push notifications.
// Called by the app after a ride is created/changed or a kid is picked up/dropped off.
//
// Deploy:  supabase functions deploy notify
// Optional text messages (v1.1): set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
//   with `supabase secrets set ...` and extra contacts with "wants texts" get an SMS
//   for pick up / drop off alerts.
import { createClient } from 'npm:@supabase/supabase-js@2';

type Leg = 'dropoff' | 'pickup';
type Trigger =
  | { type: 'ride_created'; rideId: string }
  | { type: 'ride_updated'; rideId: string }
  | { type: 'driver_assigned'; rideId: string; leg: Leg; adultId?: string | null }
  | {
      type: 'status';
      rideId: string;
      leg: Leg;
      kind: 'on_the_way' | 'picked_up' | 'dropped_off';
      etaMinutes?: number | null;
      byAdultId?: string | null;
    };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function prettyDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAY[dt.getUTCDay()]}, ${MONTH[m - 1]} ${d}`;
}
function prettyTime(t: string | null) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const trigger = (await req.json()) as Trigger;
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Who is calling? Must be signed in and in the ride's group.
    const asUser = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
    const { data: groupId } = await asUser.rpc('my_group_id');
    if (!groupId) return json({ error: 'not in a group' }, 401);

    const db = createClient(url, service);
    const { data: ride } = await db.from('rides').select('*').eq('id', trigger.rideId).single();
    if (!ride || ride.group_id !== groupId) return json({ error: 'ride not found' }, 404);

    const { data: families } = await db.from('families').select('id').eq('group_id', groupId);
    const famIds = (families ?? []).map((f) => f.id);
    const [{ data: adults }, { data: kids }, { data: pass }, { data: follows }, { data: contacts }, { data: cars }] = await Promise.all([
      db.from('adults').select('id,name,family_id').in('family_id', famIds),
      db.from('kids').select('id,name,family_id').in('family_id', famIds),
      db.from('ride_passengers').select('kid_id').eq('ride_id', ride.id),
      db.from('follows').select('*'),
      db.from('extra_contacts').select('*').in('family_id', famIds),
      db.from('ride_cars').select('leg,driver_id,kid_ids').eq('ride_id', ride.id),
    ]);

    const allKids = (kids ?? []).filter((k) => (pass ?? []).some((p) => p.kid_id === k.id));
    const allDrivers = [ride.dropoff_driver_id, ride.pickup_driver_id, ...(cars ?? []).map((c) => c.driver_id)].filter(
      Boolean,
    ) as string[];
    let rideKids = allKids;
    let drivers = [...new Set(allDrivers)];
    // A status from one driver, on a leg with several cars, is only about the kids in that car.
    if (trigger.type === 'status' && trigger.byAdultId) {
      const legCars = (cars ?? []).filter((c) => c.leg === trigger.leg);
      if (legCars.length) {
        const mainDriver = trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id;
        const placed = new Set(legCars.flatMap((c) => c.kid_ids as string[]));
        const mine = legCars.find((c) => c.driver_id === trigger.byAdultId);
        if (mine) {
          rideKids = allKids.filter((k) => (mine.kid_ids as string[]).includes(k.id));
          drivers = [trigger.byAdultId];
        } else if (mainDriver === trigger.byAdultId) {
          rideKids = allKids.filter((k) => !placed.has(k.id));
          drivers = [trigger.byAdultId];
        }
      }
    }
    const kidFams = new Set(rideKids.map((k) => k.family_id));
    const groupAdultIds = new Set((adults ?? []).map((a) => a.id));
    const recipients = new Set<string>();
    (adults ?? []).filter((a) => kidFams.has(a.family_id)).forEach((a) => recipients.add(a.id));
    drivers.forEach((d) => recipients.add(d));
    for (const f of follows ?? []) {
      if (!groupAdultIds.has(f.adult_id)) continue;
      if (f.target_type === 'kid' && rideKids.some((k) => k.id === f.target_id)) recipients.add(f.adult_id);
      if (f.target_type === 'adult' && drivers.includes(f.target_id)) recipients.add(f.adult_id);
    }

    const name = (id: string | null) => (adults ?? []).find((a) => a.id === id)?.name ?? 'Someone';
    const kidNames = rideKids.map((k) => k.name).join(', ') || 'No riders yet';
    const when = prettyDate(ride.date);
    let title = '';
    let body = '';
    switch (trigger.type) {
      case 'ride_created':
        title = `New ride: ${ride.title}`;
        body = `${when}. Riders: ${kidNames}.`;
        break;
      case 'ride_updated':
        title = `Ride changed: ${ride.title}`;
        body = `${when}. Check the times and drivers.`;
        break;
      case 'driver_assigned': {
        const main = trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id;
        const d = trigger.adultId ?? main;
        const t = trigger.leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time;
        title = `${name(d)} is driving${trigger.adultId && trigger.adultId !== main ? ' a second car' : ''}`;
        body = `${trigger.leg === 'dropoff' ? 'Drop off' : 'Pick up'} for ${ride.title}, ${when} ${prettyTime(t)}.`;
        break;
      }
      case 'status': {
        const where = trigger.leg === 'dropoff' ? ride.dropoff_location : ride.pickup_location;
        if (trigger.kind === 'on_the_way') {
          const d = trigger.byAdultId ?? (trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id);
          const eta = trigger.etaMinutes ? `in about ${trigger.etaMinutes} min` : 'soon';
          const spot = trigger.leg === 'pickup' && where ? ` at ${where}` : '';
          title = `Be ready: ${kidNames}`;
          body = `${name(d)} is on the way and will be there ${eta}${spot}. (${ride.title})`;
          break;
        }
        title = `${trigger.kind === 'picked_up' ? 'Picked up' : 'Dropped off'}: ${kidNames}`;
        body = `${ride.title}${where ? `, ${where}` : ''}.`;
        break;
      }
    }

    const ids = [...recipients];
    if (ids.length) {
      await db.from('alerts').insert(ids.map((adult_id) => ({ adult_id, ride_id: ride.id, title, body })));
      const { data: tokens } = await db.from('push_tokens').select('token').in('adult_id', ids);
      const messages = (tokens ?? []).map((t) => ({
        to: t.token,
        title,
        body,
        sound: 'default',
        channelId: 'rides',
        data: { rideId: ride.id },
      }));
      for (let i = 0; i < messages.length; i += 100) {
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(messages.slice(i, i + 100)),
        });
      }
    }

    // Text messages to extra contacts (only when Twilio is set up, only for pick up / drop off).
    const sid = Deno.env.get('TWILIO_ACCOUNT_SID');
    const tok = Deno.env.get('TWILIO_AUTH_TOKEN');
    const from = Deno.env.get('TWILIO_FROM');
    let texts = 0;
    if (sid && tok && from && trigger.type === 'status') {
      const targets = (contacts ?? []).filter((c) => kidFams.has(c.family_id) && c.wants_texts && c.phone);
      for (const c of targets) {
        const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
          method: 'POST',
          headers: { Authorization: `Basic ${btoa(`${sid}:${tok}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ To: c.phone, From: from, Body: `Caravillage: ${title}. ${body}` }),
        });
        if (r.ok) texts++;
      }
    }

    return json({ alerted: ids.length, texts });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
