import * as Location from 'expo-location';
import type { GroupData } from './types';

export interface PlaceSuggestion {
  id: string;
  /** e.g. "Canton Middle School" */
  main: string;
  /** e.g. "1100 S Main St, Canton, TX" */
  secondary: string;
  /** What gets saved on the ride. */
  value: string;
  source: 'recent' | 'google' | 'osm';
}

const GOOGLE_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
export const usingGoogle = !!GOOGLE_KEY;

// ---------------------------------------------------------------- where am I (to rank nearby places first)

let here: { latitude: number; longitude: number } | null = null;
let asked = false;

/** Asks once for location permission; used only to rank nearby places first. */
export async function warmUpLocation() {
  if (asked) return;
  asked = true;
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return;
    const last = await Location.getLastKnownPositionAsync();
    const pos = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
    here = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  } catch {
    /* no location: suggestions just aren't ranked by distance */
  }
}

// ---------------------------------------------------------------- places the group already uses

export function recentPlaces(data: GroupData, input: string): PlaceSuggestion[] {
  const q = input.trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const r of data.rides) {
    for (const p of [r.dropoff_location, r.pickup_location]) {
      const v = p.trim();
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([p]) => !q || p.toLowerCase().includes(q))
    .sort((a, b) => b[1] - a[1])
    .slice(0, q ? 3 : 5)
    .map(([p]) => {
      const [main, ...rest] = p.split(',');
      return { id: `recent:${p}`, main: main.trim(), secondary: rest.join(',').trim(), value: p, source: 'recent' as const };
    });
}

// ---------------------------------------------------------------- Google Places (when a key is set)

async function googleSuggest(input: string, sessionToken: string, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  const body: Record<string, unknown> = { input, sessionToken };
  if (here) body.locationBias = { circle: { center: here, radius: 50000 } };
  const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': GOOGLE_KEY! },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`Google Places ${res.status}`);
  const json = (await res.json()) as {
    suggestions?: {
      placePrediction?: {
        placeId: string;
        text?: { text: string };
        structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } };
      };
    }[];
  };
  return (json.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<typeof p> => !!p)
    .map((p) => {
      const main = p.structuredFormat?.mainText?.text ?? p.text?.text ?? '';
      const secondary = p.structuredFormat?.secondaryText?.text ?? '';
      return { id: `g:${p.placeId}`, main, secondary, value: secondary ? `${main}, ${secondary}` : main, source: 'google' as const };
    });
}

// ---------------------------------------------------------------- free fallback: OpenStreetMap (Photon)

async function osmSuggest(input: string, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  const params = new URLSearchParams({ q: input, limit: '6', lang: 'en' });
  if (here) {
    params.set('lat', String(here.latitude));
    params.set('lon', String(here.longitude));
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, {
    signal,
    // The public Photon server turns away requests that don't say which app they come from.
    headers: { 'User-Agent': 'Caravillage/1.0 (carpool app)', Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const json = (await res.json()) as {
    features?: {
      properties: {
        osm_id?: number;
        name?: string;
        housenumber?: string;
        street?: string;
        city?: string;
        state?: string;
        countrycode?: string;
      };
    }[];
  };
  const seen = new Set<string>();
  const out: PlaceSuggestion[] = [];
  for (const f of json.features ?? []) {
    const p = f.properties;
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const main = p.name ?? street;
    if (!main) continue;
    const secondary = [p.name ? street : '', p.city, p.state].filter(Boolean).join(', ');
    const value = secondary ? `${main}, ${secondary}` : main;
    if (seen.has(value)) continue;
    seen.add(value);
    out.push({ id: `o:${p.osm_id ?? value}`, main, secondary, value, source: 'osm' });
  }
  return out;
}


// ---------------------------------------------------------------- last resort: the phone's own map search

async function deviceSuggest(input: string): Promise<PlaceSuggestion[]> {
  const hits = await Location.geocodeAsync(input);
  const out: PlaceSuggestion[] = [];
  const seen = new Set<string>();
  for (const h of hits.slice(0, 3)) {
    const [a] = await Location.reverseGeocodeAsync({ latitude: h.latitude, longitude: h.longitude });
    if (!a) continue;
    const street = a.street ? [a.streetNumber, a.street].filter(Boolean).join(' ') : '';
    const named = a.name && a.name !== a.streetNumber && a.name !== street ? a.name : '';
    const main = named || street || a.city || input;
    const secondary = [named ? street : '', a.city, a.region].filter(Boolean).join(', ');
    const value = secondary ? `${main}, ${secondary}` : main;
    if (seen.has(value)) continue;
    seen.add(value);
    out.push({ id: `d:${value}`, main, secondary, value, source: 'osm' });
  }
  return out;
}

// If OpenStreetMap search is down or turns us away, rest it for a few minutes.
let osmPausedUntil = 0;

/** Suggestions from Google when a key is set, then OpenStreetMap, then the phone's own map search. Never throws. */
export async function searchPlaces(input: string, sessionToken: string, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  if (input.trim().length < 3) return [];
  if (GOOGLE_KEY) {
    try {
      return await googleSuggest(input, sessionToken, signal);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return [];
      console.log('Google place search failed, trying others.', String(e));
    }
  }
  if (Date.now() >= osmPausedUntil) {
    try {
      const r = await osmSuggest(input, signal);
      if (r.length) return r;
    } catch (e) {
      if ((e as Error).name === 'AbortError' || signal.aborted) return [];
      osmPausedUntil = Date.now() + 5 * 60_000;
      console.log('OpenStreetMap place search unavailable, using the phone instead.', String(e));
    }
  }
  if (signal.aborted) return [];
  try {
    return await deviceSuggest(input);
  } catch (e) {
    console.log('Phone place search failed.', String(e));
    return [];
  }
}
