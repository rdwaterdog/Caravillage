import { DeleteAccountButton } from '@/components/DeleteAccount';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/lib/dialog';
import { router } from 'expo-router';
import { Button, Card, Chip, Empty, Field, Screen, Segmented, T, Toggle } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { timeAgo } from '@/lib/dates';
import { askPermission } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { voiceAvailable } from '@/lib/voice';
import type { Alert as AlertItem } from '@/lib/types';

export default function AlertsTab() {
  const { isKid } = useData();
  return isKid ? <KidAlerts /> : <AlertsScreen />;
}

function AlertList({ alerts }: { alerts: AlertItem[] }) {
  return (
    <>
      {alerts.map((a) => (
        <Pressable
          key={a.id}
          accessibilityRole="button"
          onPress={() => a.ride_id && router.push({ pathname: '/ride/[id]', params: { id: a.ride_id } })}
        >
          <Card style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <T w="heavy" size={15} style={{ flex: 1 }}>
                {a.title}
              </T>
              <T size={12} color={colors.muted}>
                {timeAgo(a.at)}
              </T>
            </View>
            <T size={14} color="#374151">
              {a.body}
            </T>
          </Card>
        </Pressable>
      ))}
    </>
  );
}

/** A kid's own phone: their alerts, a reminder setting, and nothing to change. */
function KidAlerts() {
  const { data, meKid, backend, refresh, reminderMinutes, setReminderMinutes } = useData();
  if (!data || !meKid) return null;
  const mine = data.alerts.filter((a) => a.kid_id === meKid.id).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Screen>
      <T w="heavy" size={26}>
        Alerts
      </T>
      {mine.length === 0 ? (
        <Empty title="No alerts yet" body="You'll hear when your driver is on the way, when your ride is here, and when a ride changes." />
      ) : (
        <AlertList alerts={mine} />
      )}
      {mine.length ? (
        <Button
          kind="ghost"
          label="Clear all"
          onPress={async () => {
            await backend.clearAlerts({ kidId: meKid.id });
            await refresh();
          }}
        />
      ) : null}
      <Card>
        <T w="heavy" size={16}>
          Remind me before my rides
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[0, 10, 15, 30].map((m) => (
            <Chip key={m} label={m === 0 ? 'Off' : `${m} min before`} on={reminderMinutes === m} onPress={() => setReminderMinutes(m)} />
          ))}
        </View>
        <Button
          kind="secondary"
          label="Turn on phone notifications"
          onPress={async () => {
            const ok = await askPermission();
            Alert.alert(ok ? 'Notifications are on' : 'Notifications are off', ok ? undefined : 'You can turn them on in your phone Settings.');
          }}
        />
      </Card>
      {backend.mode === 'live' ? (
        <Button
          kind="ghost"
          label="Sign out"
          onPress={() =>
            Alert.alert('Sign out?', 'You’ll need a new code from a parent to sign back in.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', style: 'destructive', onPress: () => supabase?.auth.signOut() },
            ])
          }
        />
      ) : null}
      {backend.mode === 'live' ? <DeleteAccountButton /> : null}
    </Screen>
  );
}

function AlertsScreen() {
  const { data, me, myFamilyId, act, reminderMinutes, setReminderMinutes } = useData();
  const [tab, setTab] = useState<'feed' | 'settings'>('feed');
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  if (!data || !me) return null;

  const mine = data.alerts.filter((a) => a.adult_id === me.id).sort((a, b) => b.at.localeCompare(a.at));
  const follows = data.follows.filter((f) => f.adult_id === me.id);
  const isFollowing = (type: 'kid' | 'adult', id: string) => follows.some((f) => f.target_type === type && f.target_id === id);
  const otherKids = data.kids.filter((k) => k.family_id !== myFamilyId);
  const otherAdults = data.adults.filter((a) => a.id !== me.id);
  const myKids = data.kids.filter((k) => k.family_id === myFamilyId);
  const contacts = data.contacts.filter((c) => c.family_id === myFamilyId);

  const addContact = async () => {
    if (!cName.trim() || !myFamilyId) return;
    await act((b) =>
      b.addContact({ family_id: myFamilyId, name: cName.trim(), phone: cPhone.trim() || null, email: null, wants_texts: true }),
    );
    setCName('');
    setCPhone('');
  };

  return (
    <Screen>
      <T w="heavy" size={26}>
        Alerts
      </T>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'feed', label: 'Recent' },
          { value: 'settings', label: 'Who I hear about' },
        ]}
      />

      {tab === 'feed' ? (
        <>
          {mine.length === 0 ? (
            <Empty title="No alerts yet" body="You'll see pick ups, drop offs, and ride changes for your kids here." />
          ) : (
            <AlertList alerts={mine} />
          )}
          {mine.length ? <Button kind="ghost" label="Clear all" onPress={() => act((b) => b.clearAlerts({ adultId: me.id }))} /> : null}
        </>
      ) : (
        <>
          <Card>
            <T w="heavy" size={16}>
              Automatic
            </T>
            <T size={14} color="#374151">
              You always hear about rides for{' '}
              {myKids.length ? myKids.map((k) => k.name).join(', ') : 'your kids'}: new rides, changes, drivers, pick ups and
              drop offs. You also hear about rides you’re driving.
            </T>
            <Button kind="secondary" label="Turn on phone notifications" onPress={async () => {
              const ok = await askPermission();
              Alert.alert(ok ? 'Notifications are on' : 'Notifications are off', ok ? undefined : 'You can turn them on in your phone Settings.');
            }} />
          </Card>

          <Card>
            <T w="heavy" size={16}>
              Remind me before rides
            </T>
            <T size={13} color={colors.muted}>
              This phone reminds you before each ride: “Be ready” for your kids’ rides, and “Time to head out” when
              you’re the driver. Drivers can also tap “On my way” on a ride to tell families they’re coming.
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[0, 10, 15, 30, 60].map((m) => (
                <Chip
                  key={m}
                  label={m === 0 ? 'Off' : m === 60 ? '1 hour before' : `${m} min before`}
                  on={reminderMinutes === m}
                  onPress={() => setReminderMinutes(m)}
                />
              ))}
            </View>
          </Card>

          {voiceAvailable ? (
            <Card>
              <T w="heavy" size={16}>
                Hands-free with Siri
              </T>
              <T size={14} color="#374151">
                When you’re driving, say “Hey Siri, Caravillage on my way” or “Hey Siri, Caravillage I’m here”. It works
                in the car with CarPlay too.
              </T>
              <T size={13} color={colors.muted}>
                Siri picks the ride you’re driving now, asks if there’s more than one, and tells you which one it sent.
                Want a shorter phrase? In Apple’s Shortcuts app, make a shortcut with the Caravillage action and name it
                what you want to say.
              </T>
            </Card>
          ) : null}

          <Card>
            <T w="heavy" size={16}>
              Follow other kids
            </T>
            <T size={13} color={colors.muted}>
              Get their alerts too, for example a niece or a neighbor you help out.
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {otherKids.map((k) => (
                <Chip key={k.id} label={k.name} on={isFollowing('kid', k.id)} onPress={() => act((b) => b.setFollow(me.id, 'kid', k.id, !isFollowing('kid', k.id)))} />
              ))}
            </View>
          </Card>

          <Card>
            <T w="heavy" size={16}>
              Follow drivers
            </T>
            <T size={13} color={colors.muted}>
              Hear about every ride a driver takes.
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {otherAdults.map((a) => (
                <Chip key={a.id} label={a.name} on={isFollowing('adult', a.id)} onPress={() => act((b) => b.setFollow(me.id, 'adult', a.id, !isFollowing('adult', a.id)))} />
              ))}
            </View>
          </Card>

          <Card>
            <T w="heavy" size={16}>
              Extra contacts for my family
            </T>
            <T size={13} color={colors.muted}>
              Grandparents, sitters, anyone who should know. Text alerts to these numbers are coming in the next update.
            </T>
            {contacts.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <T w="bold">{c.name}</T>
                  {c.phone ? (
                    <T size={13} color={colors.muted}>
                      {c.phone}
                    </T>
                  ) : null}
                </View>
                <Toggle label={`Text ${c.name}`} on={c.wants_texts} onPress={() => Alert.alert('Coming soon', 'Text alerts start in the next update.')} />
                <Button kind="ghost" label="Remove" onPress={() => act((b) => b.removeContact(c.id))} />
              </View>
            ))}
            <Field placeholder="Name, e.g. Grandma Jo" value={cName} onChangeText={setCName} />
            <Field placeholder="Mobile number" value={cPhone} onChangeText={setCPhone} keyboardType="phone-pad" />
            <Button label="Add contact" onPress={addContact} disabled={!cName.trim()} />
          </Card>
        </>
      )}
    </Screen>
  );
}
