import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { SchedulableTriggerInputTypes } from 'expo-notifications';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { addDays, prettyTime, timeToDate, fromISODate, today } from './dates';
import { adultName, carOfDriver, carsFor, driverForKid, kidsOf } from './logic';
import { askPermission, ensureRideChannel } from './notifications';
import type { GroupData, Leg } from './types';

const KEY = 'caravillage.reminderMinutes';
const PREFIX = 'ride-reminder-';
export const DEFAULT_REMINDER = 15;

export async function getReminderMinutes(): Promise<number> {
  const v = await AsyncStorage.getItem(KEY);
  return v === null ? DEFAULT_REMINDER : Number(v);
}

export async function setReminderMinutes(m: number) {
  await AsyncStorage.setItem(KEY, String(m));
}

/** Reads and saves the "remind me before rides" setting. */
export function useReminderSetting() {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    getReminderMinutes().then(setMinutes);
  }, []);
  const update = async (m: number) => {
    setMinutes(m);
    await setReminderMinutes(m);
  };
  return [minutes, update] as const;
}

/**
 * Schedules reminders on this phone, a set time before each leg in the next 7 days:
 * - parents of riding kids: "Be ready"
 * - the driver: "Time to head out"
 * Works without a server (local notifications), so it also works in demo mode and Expo Go.
 */
export async function scheduleReminders(data: GroupData, meId: string | null, minutes: number, meKidId: string | null = null) {
  if (Platform.OS === 'web') return;
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    existing
      .filter((n) => n.identifier.startsWith(PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if ((!meId && !meKidId) || minutes <= 0) return;
  const now = Date.now();
  const end = addDays(today(), 7);
  const jobs: { id: string; at: Date; title: string; body: string }[] = [];

  // A kid's own phone: "Get ready" before each of their rides.
  const kid = meKidId ? data.kids.find((k) => k.id === meKidId) : undefined;
  if (kid) {
    for (const ride of data.rides) {
      if (ride.date < today() || ride.date > end || !ride.passenger_ids.includes(kid.id)) continue;
      for (const leg of ['dropoff', 'pickup'] as Leg[]) {
        const time = leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time;
        if (!time) continue;
        const at = new Date(timeToDate(time, fromISODate(ride.date)).getTime() - minutes * 60_000);
        if (at.getTime() <= now) continue;
        const where = leg === 'dropoff' ? ride.dropoff_location : ride.pickup_location;
        const who = adultName(data, driverForKid(data, ride, leg, kid.id));
        jobs.push({
          id: `${PREFIX}${ride.id}-${leg}`,
          at,
          title: `Get ready: ${ride.title}`,
          body: `${who ? `${who} is picking you up` : 'Your ride is'} at ${prettyTime(time)}${leg === 'pickup' && where ? `, ${where}` : ''}.`,
        });
      }
    }
  }

  const me = meId ? data.adults.find((a) => a.id === meId) : undefined;
  if (me) for (const ride of data.rides) {
    if (ride.date < today() || ride.date > end) continue;
    const myKids = kidsOf(data, ride).filter((k) => k.family_id === me.family_id);
    for (const leg of ['dropoff', 'pickup'] as Leg[]) {
      const time = leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time;
      if (!time) continue;
      const myCar = carOfDriver(data, ride, leg, meId);
      const where = leg === 'dropoff' ? ride.dropoff_location : ride.pickup_location;
      const at = new Date(timeToDate(time, fromISODate(ride.date)).getTime() - minutes * 60_000);
      if (at.getTime() <= now) continue;
      if (myCar) {
        const riders = myCar.kids.map((k) => k.name).join(', ') || 'the riders';
        jobs.push({
          id: `${PREFIX}${ride.id}-${leg}`,
          at,
          title: `Time to head out: ${ride.title}`,
          body: `${leg === 'dropoff' ? 'Drop off' : 'Pick up'} ${riders} at ${prettyTime(time)}${where ? `, ${where}` : ''}. Tap "On my way" in the app when you leave.`,
        });
      } else if (myKids.length) {
        const names = myKids.map((k) => k.name).join(' and ');
        const car = carsFor(data, ride, leg).find((c) => c.kids.some((k) => k.family_id === me.family_id));
        const who = adultName(data, car?.driverId ?? null);
        jobs.push({
          id: `${PREFIX}${ride.id}-${leg}`,
          at,
          title: `Be ready: ${names}`,
          body: who
            ? `${who} is driving for ${ride.title} at ${prettyTime(time)}.`
            : `${ride.title} at ${prettyTime(time)} still needs a driver!`,
        });
      }
    }
  }
  if (!jobs.length || !(await askPermission())) return;
  const channelId = await ensureRideChannel();
  for (const j of jobs.slice(0, 50)) {
    await Notifications.scheduleNotificationAsync({
      identifier: j.id,
      content: { title: j.title, body: j.body },
      trigger: { type: SchedulableTriggerInputTypes.DATE, date: j.at, ...(channelId ? { channelId } : {}) },
    });
  }
}

/** Keeps this phone's reminders in step with the rides. */
export function useRideReminders(data: GroupData | null, meId: string | null, meKidId: string | null, minutes: number | null) {
  useEffect(() => {
    if (!data || minutes === null) return;
    const t = setTimeout(() => {
      scheduleReminders(data, meId, minutes, meKidId).catch((e) => console.warn('reminders failed', e));
    }, 800);
    return () => clearTimeout(t);
  }, [data, meId, meKidId, minutes]);
}
