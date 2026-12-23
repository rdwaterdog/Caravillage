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
      kind: 'on_the_way' | 'arrived' | 'picked_up' | 'dropped_off';
      etaMinutes?: number | null;
      byAdultId?: string | null;
    };

/** Sent by Siri (plugins/ios/RideVoice.swift). It has a voice key instead of a sign-in. */
interface VoiceRequest {
  type: 'voice';
  key: string;
  kind: 'on_the_way' | 'arrived';
  /** The phone's local time, "2026-12-23T15:05". Ride times are plain local times too. */
  now: string;
  /** The ride the driver picked after being asked, as "rideId:leg". */
  pick?: string;
}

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

const minutes = (local: string) => Date.parse(`${local}:00Z`) / 60000;
const listOf = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * Works out which ride a driver means when they say "On my way" or "I'm here", and records it.
 * Looks at rides they drive from 1 hour ago to 2 hours from now that aren't picked up yet.
 * Asks which one when it isn't clear, because a wrong guess alerts the wrong families.
 */
// deno-lint-ignore no-explicit-any
async function voiceStatus(db: any, req: VoiceRequest) {
  const stop = (say: string, status = 200) => ({ reply: json({ say }, status) });
  if (!['on_the_way', 'arrived'].includes(req.kind) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(req.now)) {
    return stop("Something went wrong, so I didn't send anything.", 400);
  }

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(req.key)));
  const keyHash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const { data: owner } = await db.from('voice_keys').select('adult_id').eq('key_hash', keyHash).maybeSingle();
  if (!owner) return stop('Open Caravillage on your phone and sign in again. Then I can send ride updates.', 401);
  const me: string = owner.adult_id;
  const { data: adult } = await db.from('adults').select('family_id').eq('id', me).single();
  const { data: family } = await db.from('families').select('group_id').eq('id', adult.family_id).single();
  const groupId: string = family.group_id;

  const now = minutes(req.now);
  const day = (offset: number) => new Date((now + offset * 1440) * 60000).toISOString().slice(0, 10);
  const { data: rides } = await db.from('rides').select('*').eq('group_id', groupId).gte('date', day(-1)).lte('date', day(1));
  const rideIds = (rides ?? []).map((r: { id: string }) => r.id);
  const [{ data: cars }, { data: events }] = await Promise.all([
    db.from('ride_cars').select('ride_id,leg,driver_id').in('ride_id', rideIds),
    db.from('ride_events').select('ride_id,leg,kind,by_adult_id,at').in('ride_id', rideIds),
  ]);

  // deno-lint-ignore no-explicit-any
  const options: { id: string; ride: any; leg: Leg; name: string; label: string; away: number; sent: boolean; justSent: boolean; enRoute: boolean }[] = [];
  for (const ride of rides ?? []) {
    for (const leg of ['dropoff', 'pickup'] as Leg[]) {
      const time = ride[`${leg}_time`];
      if (!time) continue;
      const extra = (cars ?? []).filter((c: any) => c.ride_id === ride.id && c.leg === leg);
      if (ride[`${leg}_driver_id`] !== me && !extra.some((c: any) => c.driver_id === me)) continue;
      const away = minutes(`${ride.date}T${time.slice(0, 5)}`) - now;
      if (away < -60 || away > 120) continue;
      // With several cars, only what this driver marked counts.
      const done = (events ?? []).filter(
        (e: any) => e.ride_id === ride.id && e.leg === leg && (!extra.length || e.by_adult_id === me),
      );
      const has = (kind: string) => done.some((e: any) => e.kind === kind);
      if (has('picked_up') || has('dropped_off')) continue;
      const name = `${ride.title} ${leg === 'dropoff' ? 'drop off' : 'pick up'}`;
      options.push({
        id: `${ride.id}:${leg}`,
        ride,
        leg,
        name,
        label: `${name} at ${prettyTime(time)}`,
        away: Math.abs(away),
        sent: has(req.kind),
        justSent: done.some((e: any) => e.kind === req.kind && Date.now() - Date.parse(e.at) < 2 * 60000),
        enRoute: has('on_the_way') && !has('arrived'),
      });
    }
  }
  options.sort((a, b) => a.away - b.away);

  let chosen = options.find((o) => o.id === req.pick);
  if (!chosen) {
    if (!options.length) return stop("I don't see a ride you're driving in the next two hours, so I didn't send anything.");
    // Siri or the driver may repeat a request that already went through.
    const repeat = options.find((o) => o.justSent);
    if (repeat) return stop(`That was already sent for ${repeat.name}.`);
    const enRoute = options.filter((o) => o.enRoute);
    if (options.length === 1) chosen = options[0];
    else if (req.kind === 'arrived' && enRoute.length === 1) chosen = enRoute[0];
    else if (!options[0].sent && options[1].away - options[0].away >= 30) chosen = options[0];
    else {
      // Same title and time twice: add the place so the two can be told apart.
      const choices = options.slice(0, 5).map((o) => {
        const same = options.filter((x) => x.label === o.label).length > 1;
        const place = o.ride[`${o.leg}_location`];
        return { id: o.id, label: same && place ? `${o.label}, ${place}` : o.label };
      });
      return { reply: json({ say: 'Which ride?', choices }) };
    }
  }

  const { error } = await db
    .from('ride_events')
    .insert({ ride_id: chosen.ride.id, leg: chosen.leg, kind: req.kind, by_adult_id: me });
  if (error) return stop("Something went wrong, so I didn't send anything.", 500);
  const trigger: Trigger = { type: 'status', rideId: chosen.ride.id, leg: chosen.leg, kind: req.kind, byAdultId: me };
  return { groupId, trigger, name: chosen.name };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const request = (await req.json()) as Trigger | VoiceRequest;
    const url = Deno.env.get('SUPABASE_URL')!;
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const db = createClient(url, service);

    let trigger: Trigger;
    let groupId: string;
    let voiceRide: string | null = null;
    if (request.type === 'voice') {
      const voice = await voiceStatus(db, request);
      if ('reply' in voice) return voice.reply;
      ({ trigger, groupId, name: voiceRide } = voice);
    } else {
      // Who is calling? Must be signed in and in the ride's group.
      const asUser = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
      const { data } = await asUser.rpc('my_group_id');
      if (!data) return json({ error: 'not in a group' }, 401);
      groupId = data;
      trigger = request;
    }

    const { data: ride } = await db.from('rides').select('*').eq('id', trigger.rideId).single();
    if (!ride || ride.group_id !== groupId) return json({ error: 'ride not found' }, 404);

    const { data: families } = await db.from('families').select('id').eq('group_id', groupId);
    const famIds = (families ?? []).map((f) => f.id);
    const [{ data: adults }, { data: kids }, { data: pass }, { data: follows }, { data: contacts }, { data: cars }] = await Promise.all([
      db.from('adults').select('id,name,family_id').in('family_id', famIds),
      db.from('kids').select('id,name,family_id,user_id').in('family_id', famIds),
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
        if (trigger.kind === 'arrived') {
          const d = trigger.byAdultId ?? (trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id);
          title = `Ride is here: ${kidNames}`;
          body = `${name(d)} is here${where ? ` at ${where}` : ''}. (${ride.title})`;
          break;
        }
        title = `${trigger.kind === 'picked_up' ? 'Picked up' : 'Dropped off'}: ${kidNames}`;
        body = `${ride.title}${where ? `, ${where}` : ''}.`;
        break;
      }
    }

    // Kids with their own phone (view only) hear about their rides, worded for them.
    // Not pick up / drop off: they were there.
    const kidsHear = trigger.type !== 'status' || trigger.kind === 'on_the_way' || trigger.kind === 'arrived';
    const kidIds = kidsHear ? rideKids.filter((k) => k.user_id).map((k) => k.id) : [];
    let kidTitle = title;
    let kidBody = body;
    {
      const when = prettyDate(ride.date);
      if (trigger.type === 'ride_created') {
        kidBody = `${when}. Open the app to see who's driving.`;
      } else if (trigger.type === 'ride_updated') {
        kidTitle = `Your ride changed: ${ride.title}`;
        kidBody = `${when}. Check the new times.`;
      } else if (trigger.type === 'driver_assigned') {
        const main = trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id;
        kidTitle = `${name(trigger.adultId ?? main)} is driving you`;
      } else if (trigger.type === 'status') {
        const d = name(trigger.byAdultId ?? (trigger.leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id));
        const where = trigger.leg === 'dropoff' ? ride.dropoff_location : ride.pickup_location;
        if (trigger.kind === 'arrived') {
          kidTitle = 'Your ride is here!';
          kidBody = `${d} is here${where ? ` at ${where}` : ''}. (${ride.title})`;
        } else {
          const eta = trigger.etaMinutes ? `in about ${trigger.etaMinutes} min` : 'soon';
          kidTitle = `${d} is on the way`;
          kidBody = `Get ready! They'll be there ${eta}${where ? ` at ${where}` : ''}. (${ride.title})`;
        }
      }
    }

    const ids = [...recipients];
    const push = (t: { token: string }, ti: string, bo: string) => ({
      to: t.token,
      title: ti,
      body: bo,
      sound: 'default',
      channelId: 'rides',
      data: { rideId: ride.id },
    });
    if (ids.length || kidIds.length) {
      const rows = [
        ...ids.map((adult_id) => ({ adult_id, ride_id: ride.id, title, body })),
        ...kidIds.map((kid_id) => ({ kid_id, ride_id: ride.id, title: kidTitle, body: kidBody })),
      ];
      await db.from('alerts').insert(rows);
      const [{ data: tokens }, { data: kidTokens }] = await Promise.all([
        ids.length ? db.from('push_tokens').select('token').in('adult_id', ids) : Promise.resolve({ data: [] }),
        kidIds.length ? db.from('push_tokens').select('token').in('kid_id', kidIds) : Promise.resolve({ data: [] }),
      ]);
      const messages = [
        ...(tokens ?? []).map((t) => push(t, title, body)),
        ...(kidTokens ?? []).map((t) => push(t, kidTitle, kidBody)),
      ];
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

    let say: string | undefined;
    if (voiceRide && trigger.type === 'status') {
      const news = trigger.kind === 'arrived' ? "you're here" : "you're on the way";
      const riders = listOf(rideKids.map((k) => k.name));
      say = riders
        ? `Done. I sent word that ${news} for ${voiceRide}, with ${riders}.`
        : `I marked that ${news} for ${voiceRide}, but it has no riders yet.`;
    }
    return json({ alerted: ids.length, kids: kidIds.length, texts, say });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
