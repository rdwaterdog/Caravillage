import { Platform, Settings } from 'react-native';
import { isLive, supabase } from './supabase';

/**
 * Hands-free "On my way" / "I'm here" with Siri, on the iPhone or in CarPlay.
 * The Siri side is plugins/ios/RideVoice.swift. It runs without opening the app, so it can't
 * use the app's sign-in: it reads a key saved here in the iPhone's settings store.
 */
export const voiceAvailable = Platform.OS === 'ios' && isLive;

const KEY = 'caravillage.voice.key';
const ADULT = 'caravillage.voice.adult';

/** Gives this iPhone a voice key for the signed-in driver, once. */
export async function setUpVoice(adultId: string) {
  if (!voiceAvailable || !supabase) return;
  if (Settings.get(KEY) && Settings.get(ADULT) === adultId) return;
  const { data, error } = await supabase.rpc('create_voice_key');
  if (error) throw error;
  Settings.set({
    [KEY]: data as string,
    [ADULT]: adultId,
    'caravillage.voice.url': `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/notify`,
    'caravillage.voice.apikey': process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  });
}

/** On sign out: Siri stops sending updates from this phone. */
export async function forgetVoice() {
  if (!voiceAvailable || !supabase) return;
  const key = Settings.get(KEY);
  if (!key) return;
  Settings.set({ [KEY]: '', [ADULT]: '' });
  await supabase.rpc('remove_voice_key', { voice_key: key });
}
