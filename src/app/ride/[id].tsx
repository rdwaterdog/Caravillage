import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/lib/dialog';
import { Avatar, Button, Card, Chip, Empty, KindBadge, Screen, T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { prettyDate, prettyTime } from '@/lib/dates';
import { adultName, kidsOf, legLabel } from '@/lib/logic';
import { navigateTo } from '@/lib/maps';
import { colors } from '@/lib/theme';
import type { GroupData, Leg, Ride, RideEventKind } from '@/lib/types';

function LegCard({ data, ride, leg }: { data: GroupData; ride: Ride; leg: Leg }) {
  const { me, act } = useData();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [etaOpen, setEtaOpen] = useState(false);
  const time = leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time;
  const where = leg === 'dropoff' ? ride.dropoff_location : ride.pickup_location;
  const driverId = leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id;
  const events = data.events.filter((e) => e.ride_id === ride.id && e.leg === leg).sort((a, b) => a.at.localeCompare(b.at));
  const done = new Set(events.map((e) => e.kind));
  const isDrop = leg === 'dropoff';

  if (!time) return null;

  const setDriver = async (id: string | null) => {
    setBusy('driver');
    try {
      await act((b) => b.setDriver(ride.id, leg, id), id ? { type: 'driver_assigned', rideId: ride.id, leg } : undefined);
      setPicking(false);
    } catch (e) {
      Alert.alert('Could not save', String(e));
    } finally {
      setBusy(null);
    }
  };

  const mark = async (kind: RideEventKind, etaMinutes: number | null = null) => {
    setBusy(kind);
    setEtaOpen(false);
    try {
      await act((b) => b.addEvent(ride.id, leg, kind, me?.id ?? null, etaMinutes), {
        type: 'status',
        rideId: ride.id,
        leg,
        kind,
        etaMinutes,
      });
    } catch (e) {
      Alert.alert('Could not save', String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ borderTopWidth: 4, borderTopColor: isDrop ? colors.teal : colors.orange }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T w="heavy" size={13} color={isDrop ? colors.teal : colors.orange} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {legLabel(leg)}
        </T>
        <T w="heavy" size={20}>
          {prettyTime(time)}
        </T>
      </View>
      {where ? (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name="location-outline" size={18} color={colors.muted} />
          <T size={15} color={colors.text} style={{ flex: 1 }}>
            {where}
          </T>
          <Button
            kind="secondary"
            label="Directions"
            onPress={() => navigateTo(where)}
            icon={<Ionicons name="navigate" size={16} color={colors.teal} />}
            style={{ minHeight: 40, paddingHorizontal: 12 }}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {driverId ? <Avatar name={adultName(data, driverId) ?? '?'} size={36} color={data.families.find((f) => f.id === data.adults.find((a) => a.id === driverId)?.family_id)?.color} /> : null}
        <View style={{ flex: 1 }}>
          <T size={12} w="bold" color={colors.muted}>
            Driver
          </T>
          <T w="heavy" size={16} color={driverId ? colors.text : colors.warn}>
            {adultName(data, driverId) ?? 'Needs a driver'}
          </T>
        </View>
        <Button kind="ghost" label={picking ? 'Close' : 'Change'} onPress={() => setPicking((p) => !p)} />
      </View>
      {!driverId && me && !picking ? (
        <Button label="I'll drive" onPress={() => setDriver(me.id)} busy={busy === 'driver'} />
      ) : null}
      {picking ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {data.adults.map((a) => (
            <Chip key={a.id} label={a.name} on={a.id === driverId} onPress={() => setDriver(a.id)} />
          ))}
          {driverId ? <Chip label="No driver yet" on={false} onPress={() => setDriver(null)} /> : null}
        </View>
      ) : null}
      {!done.has('picked_up') ? (
        etaOpen ? (
          <View style={{ gap: 8 }}>
            <T w="bold" size={14}>
              Tell the families to be ready. How far away are you?
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[2, 5, 10, 15, 20].map((m) => (
                <Chip key={m} label={`${m} min`} on={false} onPress={() => mark('on_the_way', m)} />
              ))}
              <Chip label="Cancel" on={false} onPress={() => setEtaOpen(false)} />
            </View>
          </View>
        ) : (
          <Button
            kind={done.has('on_the_way') ? 'secondary' : 'primary'}
            label={done.has('on_the_way') ? 'On my way ✓ (send again)' : 'On my way: tell them to be ready'}
            onPress={() => setEtaOpen(true)}
            busy={busy === 'on_the_way'}
            icon={<Ionicons name="car" size={18} color={done.has('on_the_way') ? colors.teal : '#fff'} />}
          />
        )
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          style={{ flex: 1 }}
          kind={done.has('picked_up') ? 'secondary' : 'primary'}
          label={done.has('picked_up') ? 'Picked up ✓' : 'Picked up'}
          onPress={() => mark('picked_up')}
          busy={busy === 'picked_up'}
        />
        <Button
          style={{ flex: 1 }}
          kind={done.has('dropped_off') ? 'secondary' : 'primary'}
          label={done.has('dropped_off') ? 'Dropped off ✓' : 'Dropped off'}
          onPress={() => mark('dropped_off')}
          busy={busy === 'dropped_off'}
        />
      </View>
      {events.map((e) => (
        <T key={e.id} size={13} color={colors.muted}>
          {e.kind === 'on_the_way'
            ? `On the way${e.eta_minutes ? ` (about ${e.eta_minutes} min)` : ''}`
            : e.kind === 'picked_up'
              ? 'Picked up'
              : 'Dropped off'}{' '}
          at{' '}
          {new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          {e.by_adult_id ? ` by ${adultName(data, e.by_adult_id)}` : ''}
        </T>
      ))}
    </Card>
  );
}

export default function RideDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, act } = useData();
  const ride = data?.rides.find((r) => r.id === id);

  if (!data || !ride) {
    return (
      <Screen>
        <Empty title="Ride not found" body="It may have been deleted." />
      </Screen>
    );
  }

  const kids = kidsOf(data, ride);

  const remove = () =>
    Alert.alert('Delete this ride?', 'Everyone in the group will stop seeing it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await act((b) => b.deleteRide(ride.id));
          router.back();
        },
      },
    ]);

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/ride/new', params: { edit: ride.id } })} hitSlop={10}>
              <T w="heavy" color={colors.teal}>
                Edit
              </T>
            </Pressable>
          ),
        }}
      />
      <View style={{ gap: 6 }}>
        <KindBadge kind={ride.kind} />
        <T w="heavy" size={26}>
          {ride.title}
        </T>
        <T w="bold" size={15} color="#374151">
          {prettyDate(ride.date)}
        </T>
      </View>

      <LegCard data={data} ride={ride} leg="dropoff" />
      <LegCard data={data} ride={ride} leg="pickup" />

      <Card>
        <T w="heavy" size={16}>
          Riders ({kids.length})
        </T>
        {kids.length === 0 ? <T color={colors.muted}>No riders yet. Tap Edit to add kids.</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {kids.map((k) => {
            const fam = data.families.find((f) => f.id === k.family_id);
            return (
              <View key={k.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.chipBg, borderRadius: 999, paddingRight: 12, padding: 3 }}>
                <Avatar name={k.name} size={28} color={fam?.color} />
                <T w="bold" size={14}>
                  {k.name}
                </T>
              </View>
            );
          })}
        </View>
      </Card>

      {ride.notes_drivers ? (
        <Card>
          <T w="heavy" size={14} color={colors.teal}>
            Notes for drivers
          </T>
          <T size={15}>{ride.notes_drivers}</T>
        </Card>
      ) : null}
      {ride.notes_passengers ? (
        <Card>
          <T w="heavy" size={14} color={colors.orange}>
            Notes for riders and parents
          </T>
          <T size={15}>{ride.notes_passengers}</T>
        </Card>
      ) : null}

      <Button kind="danger" label="Delete ride" onPress={remove} />
    </Screen>
  );
}
