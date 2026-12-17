import { Linking, Platform } from 'react-native';
import { buildIcs } from '../../supabase/functions/_shared/ics';
import { carsFor, legPlace, legTime } from './logic';
import type { GroupData, Leg, Ride } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
function gStamp(date: string, hhmm: string, plus = 0) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, h, mi + plus));
  return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`;
}

/** A Google Calendar "add event" link for one leg of a ride. Works on any phone or computer. */
export function addToGoogleCalendarUrl(data: GroupData, ride: Ride, leg: Leg): string | null {
  const time = legTime(ride, leg);
  if (!time) return null;
  const cars = carsFor(data, ride, leg);
  const name = (id: string | null) => data.adults.find((a) => a.id === id)?.name ?? 'Needs a driver';
  const details = [
    ...cars.map((c) => `${name(c.driverId)}: ${c.kids.map((k) => k.name).join(', ') || 'no riders'}`),
    ride.notes_drivers ? `\nNotes for drivers: ${ride.notes_drivers}` : '',
    ride.notes_passengers ? `\nNotes for riders: ${ride.notes_passengers}` : '',
    '\nFrom Caravillage',
  ].join('\n');
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${ride.title} ${leg === 'dropoff' ? 'drop off' : 'pick up'}`,
    dates: `${gStamp(ride.date, time)}/${gStamp(ride.date, time, 30)}`,
    location: legPlace(ride, leg),
    details,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

export function openUrl(url: string) {
  return Linking.openURL(url);
}

/** Private feed links for a calendar token (live mode). */
export function feedLinks(token: string, scope: 'family' | 'group') {
  const base = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  const https = `${base}/functions/v1/calendar?token=${token}&scope=${scope}`;
  const webcal = https.replace(/^https?:/, 'webcal:');
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
  };
}

/** Builds a calendar file from the rides on this phone (my family or the whole group). */
export function icsFromData(data: GroupData, familyId: string | null, scope: 'family' | 'group') {
  return buildIcs({
    calendarName: `${data.group.name}${scope === 'family' ? ' (my family)' : ''}`,
    rides: data.rides,
    adults: data.adults,
    kids: data.kids,
    cars: data.cars ?? [],
    familyId,
    scope,
  });
}

/** Web only: downloads a .ics file the person can open in their calendar app. */
export function downloadIcs(filename: string, text: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}

