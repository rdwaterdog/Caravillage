import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let channelTried = false;
let channelOk = false;

/**
 * Makes the Android "Ride alerts" channel. Expo Go on Android can refuse this
 * (a NullPointerException inside Expo Go since SDK 53), so a failure is not fatal:
 * alerts then go to the app's default channel. Returns the channel id to use, or
 * undefined for the default.
 */
export async function ensureRideChannel(): Promise<string | undefined> {
  if (Platform.OS !== 'android') return undefined;
  if (!channelTried) {
    channelTried = true;
    try {
      await Notifications.setNotificationChannelAsync('rides', {
        name: 'Ride alerts',
        importance: AndroidImportance.HIGH,
      });
      channelOk = true;
    } catch (e) {
      console.log('Ride alerts channel not available here, using the default channel.', String(e));
    }
  }
  return channelOk ? 'rides' : undefined;
}

export async function askPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') await ensureRideChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** Shows an alert on this phone right now (used in demo mode). */
export async function showLocal(title: string, body: string) {
  try {
    if (!(await askPermission())) return;
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch (e) {
    console.warn('local notification failed', e);
  }
}

/**
 * Expo push token for this phone. Needs a real device and an EAS project id
 * (set by `eas init`). Android push needs a development build, not Expo Go.
 */
export async function getPushToken(): Promise<string | null> {
  try {
    if (!Device.isDevice) return null;
    // Expo Go on Android can't get push tokens (needs a development build).
    if (Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient') return null;
    if (!(await askPermission())) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null;
    const t = await Notifications.getExpoPushTokenAsync({ projectId });
    return t.data;
  } catch (e) {
    console.warn('push token failed', e);
    return null;
  }
}
