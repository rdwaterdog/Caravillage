// Supabase Edge Function: a private calendar feed of rides that Google Calendar,
// Apple Calendar or Outlook can subscribe to. Calendars refresh it on their own
// (Google every few hours, Apple about hourly).
//
// URL: https://<project>.supabase.co/functions/v1/calendar?token=<token>&scope=family|group
// The token comes from my_calendar_token() in the app (More > Calendar sync).
//
// Deploy WITHOUT sign-in checks, because calendar apps can't sign in (the token is the key):
//   supabase functions deploy calendar --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildIcs } from '../_shared/ics.ts';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const token = url.searchParams.get('token') ?? '';
  const scope = url.searchParams.get('scope') === 'group' ? 'group' : 'family';
  if (!/^[0-9a-f]{20,64}$/.test(token)) return new Response('Missing or bad token', { status: 400 });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: feed } = await db.from('calendar_feeds').select('adult_id').eq('token', token).maybeSingle();
  if (!feed) return new Response('Calendar link not found. Get a new one in the Caravillage app.', { status: 404 });

  const { data: me } = await db.from('adults').select('id,family_id').eq('id', feed.adult_id).single();
  const { data: fam } = await db.from('families').select('group_id').eq('id', me!.family_id).single();
  const groupId = fam!.group_id as string;

  const from = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const { data: families } = await db.from('families').select('id').eq('group_id', groupId);
  const famIds = (families ?? []).map((f) => f.id);
  const [{ data: group }, { data: adults }, { data: kids }, { data: rides }] = await Promise.all([
    db.from('groups').select('name').eq('id', groupId).single(),
    db.from('adults').select('id,name,family_id').in('family_id', famIds),
    db.from('kids').select('id,name,family_id').in('family_id', famIds),
    db.from('rides').select('*').eq('group_id', groupId).gte('date', from).order('date'),
  ]);
  const rideIds = (rides ?? []).map((r) => r.id);
  const [{ data: pass }, { data: cars }] = await Promise.all([
    db.from('ride_passengers').select('ride_id,kid_id').in('ride_id', rideIds),
    db.from('ride_cars').select('ride_id,leg,driver_id,kid_ids').in('ride_id', rideIds),
  ]);

  const ics = buildIcs({
    calendarName: `${group?.name ?? 'Carpool'}${scope === 'family' ? ' (my family)' : ''}`,
    rides: (rides ?? []).map((r) => ({
      ...r,
      passenger_ids: (pass ?? []).filter((p) => p.ride_id === r.id).map((p) => p.kid_id),
    })),
    adults: adults ?? [],
    kids: kids ?? [],
    cars: cars ?? [],
    familyId: me!.family_id,
    scope,
  });
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="caravillage.ics"',
      'Cache-Control': 'max-age=900',
    },
  });
});
