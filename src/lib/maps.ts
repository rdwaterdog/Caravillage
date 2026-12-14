import { ActionSheetIOS, Linking, Platform } from 'react-native';
import { Alert } from './dialog';

const googleDirections = (q: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}&travelmode=driving`;

async function openGoogle(q: string) {
  // On iPhone, prefer the Google Maps app; fall back to the web link (which also hands off to the app if installed).
  if (Platform.OS === 'ios') {
    const app = `comgooglemaps://?daddr=${encodeURIComponent(q)}&directionsmode=driving`;
    try {
      await Linking.openURL(app);
      return;
    } catch {
      /* not installed */
    }
  }
  await Linking.openURL(googleDirections(q));
}

async function openApple(q: string) {
  await Linking.openURL(`http://maps.apple.com/?daddr=${encodeURIComponent(q)}&dirflg=d`);
}

/** Start driving directions to a place. Android: Google Maps. iPhone: asks Google Maps or Apple Maps. */
export function navigateTo(place: string) {
  const q = place.trim();
  if (!q) return;
  const fail = () => Alert.alert('Could not open maps', 'Check that a maps app is installed.');
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: `Directions to ${q}`, options: ['Google Maps', 'Apple Maps', 'Cancel'], cancelButtonIndex: 2 },
      (i) => {
        if (i === 0) openGoogle(q).catch(fail);
        if (i === 1) openApple(q).catch(fail);
      },
    );
  } else {
    openGoogle(q).catch(fail);
  }
}
