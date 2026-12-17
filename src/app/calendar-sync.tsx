import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { Button, Card, Screen, Segmented, T } from '@/components/ui';
import { downloadIcs, feedLinks, icsFromData, openUrl } from '@/lib/calendarSync';
import { useData } from '@/lib/DataContext';
import { Alert } from '@/lib/dialog';
import { colors } from '@/lib/theme';

export default function CalendarSync() {
  const { data, backend, myFamilyId } = useData();
  const [scope, setScope] = useState<'family' | 'group'>('family');
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const live = backend.mode === 'live';

  useEffect(() => {
    if (live && backend.calendarToken) backend.calendarToken().then(setToken).catch(() => setToken(null));
  }, [live, backend]);

  if (!data) return null;
  const links = token ? feedLinks(token, scope) : null;

  const download = () => {
    const ok = downloadIcs(`caravillage-${scope}.ics`, icsFromData(data, myFamilyId, scope));
    if (!ok) Alert.alert('Not on phones in demo mode', 'Open the app in a web browser (press w) to download a calendar file.');
  };

  const reset = () =>
    Alert.alert('Make a new link?', 'The old link stops working. Calendars that use it need the new one.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'New link',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            setToken((await backend.resetCalendarToken?.()) ?? null);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Calendar sync' }} />
      <T size={15} color={colors.text}>
        Put rides in the calendar you already use. Drives, drop offs and pick ups show up with the place, the driver and who’s riding,
        and changes in Caravillage flow through on their own.
      </T>
      <Segmented
        value={scope}
        onChange={setScope}
        options={[
          { value: 'family', label: 'My family' },
          { value: 'group', label: 'Whole group' },
        ]}
      />

      {live ? (
        <>
          <Card>
            <T w="heavy" size={17}>
              Google Calendar
            </T>
            <T size={14} color={colors.text}>
              Opens Google Calendar and asks to add the Caravillage calendar. Best done once on a computer; it then shows on your phone too.
            </T>
            <Button
              label="Add to Google Calendar"
              disabled={!links}
              onPress={() => links && openUrl(links.google)}
              icon={<Ionicons name="logo-google" size={18} color="#fff" />}
            />
          </Card>
          <Card>
            <T w="heavy" size={17}>
              iPhone, Mac or Outlook
            </T>
            <T size={14} color={colors.text}>
              On iPhone this opens “Subscribe to calendar”. In Outlook, choose Add calendar, From internet, and paste the link.
            </T>
            <Button
              kind={Platform.OS === 'ios' ? 'primary' : 'secondary'}
              label="Subscribe in Apple Calendar"
              disabled={!links}
              onPress={() => links && openUrl(links.webcal)}
              icon={<Ionicons name="logo-apple" size={18} color={Platform.OS === 'ios' ? '#fff' : colors.teal} />}
            />
            <Button kind="secondary" label="Share the link" disabled={!links} onPress={() => links && Share.share({ message: links.https })} />
          </Card>
          <T size={12} color={colors.muted}>
            This link is private to you. Anyone who has it can see your group’s rides, so only share it with your own devices.
          </T>
          <Button kind="ghost" label="Stop the old link and make a new one" onPress={reset} busy={busy} />
        </>
      ) : (
        <Card>
          <T w="heavy" size={17}>
            Demo mode
          </T>
          <T size={14} color={colors.text}>
            Live calendar links start working once the app is connected to Supabase (see the README). For now you can download a
            calendar file from the web version, or use “Add to my calendar” on any ride.
          </T>
          <Button label="Download calendar file (.ics)" onPress={download} icon={<Ionicons name="download-outline" size={18} color="#fff" />} />
        </Card>
      )}
      <View style={{ height: 12 }} />
    </Screen>
  );
}
