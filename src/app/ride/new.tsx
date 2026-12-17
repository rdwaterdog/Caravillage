import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Alert } from '@/lib/dialog';
import { PlaceField } from '@/components/PlaceField';
import { Button, Card, Chip, DateField, Empty, Field, Label, Screen, T, TimeField, Toggle } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { today } from '@/lib/dates';
import { navigateTo } from '@/lib/maps';
import { colors, kindStyle } from '@/lib/theme';
import type { GroupData, Leg, RideDraft, RideKind } from '@/lib/types';

const QUICK: { label: string; title: string; kind: RideKind; drop: string | null; pick: string | null }[] = [
  { label: 'School run', title: 'School run', kind: 'school', drop: '07:40', pick: '15:10' },
  { label: 'Practice', title: 'Practice', kind: 'sports', drop: '17:30', pick: '19:00' },
  { label: 'Game', title: 'Game', kind: 'sports', drop: '18:00', pick: '20:00' },
  { label: 'Sleepover', title: 'Sleepover', kind: 'sleepover', drop: '18:00', pick: null },
];

function DriverPicker({ data, value, onChange }: { data: GroupData; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <View>
      <Label>Driver</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Needs a driver" on={value === null} onPress={() => onChange(null)} color={colors.warn} />
        {data.adults.map((a) => (
          <Chip key={a.id} label={a.name} on={value === a.id} onPress={() => onChange(a.id)} />
        ))}
      </View>
    </View>
  );
}

function SeatsPicker({ value, riders, onChange }: { value: number | null; riders: number; onChange: (v: number | null) => void }) {
  const short = value !== null && riders > value;
  return (
    <View>
      <Label>Open seats for kids</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Not sure" on={value === null} onPress={() => onChange(null)} />
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <Chip key={n} label={String(n)} on={value === n} onPress={() => onChange(n)} />
        ))}
      </View>
      {short ? (
        <T size={13} w="bold" color={colors.warn} style={{ marginTop: 6 }}>
          {riders} riders but {value} seats. After saving, another parent can tap “Add a car” on the ride.
        </T>
      ) : null}
    </View>
  );
}

export default function NewRide() {
  const { isKid } = useData();
  if (isKid) {
    return (
      <Screen>
        <Empty title="Only parents can add or change rides" body="Ask a parent if your ride needs a change." />
      </Screen>
    );
  }
  return <NewRideForm />;
}

function NewRideForm() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const { data, act } = useData();
  const existing = edit ? data?.rides.find((r) => r.id === edit) : undefined;

  const [d, setD] = useState<RideDraft>(() =>
    existing
      ? (({ id: _i, group_id: _g, created_by: _c, ...rest }) => rest)(existing)
      : {
          title: '',
          kind: 'school',
          date: today(),
          dropoff_time: '07:40',
          dropoff_location: '',
          dropoff_driver_id: null,
          pickup_time: '15:10',
          pickup_location: '',
          pickup_driver_id: null,
          dropoff_seats: null,
          pickup_seats: null,
          notes_drivers: '',
          notes_passengers: '',
          passenger_ids: [],
        },
  );
  const [weeks, setWeeks] = useState(1);
  const [saving, setSaving] = useState(false);

  if (!data) return null;
  const set = <K extends keyof RideDraft>(k: K, v: RideDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const toggleKid = (id: string) =>
    set('passenger_ids', d.passenger_ids.includes(id) ? d.passenger_ids.filter((x) => x !== id) : [...d.passenger_ids, id]);

  const save = async () => {
    if (!d.title.trim()) return Alert.alert('Add a title', 'For example "School run" or "Volleyball practice".');
    if (!d.dropoff_time && !d.pickup_time) return Alert.alert('Add a time', 'A ride needs a drop off or a pick up.');
    setSaving(true);
    try {
      const draft = { ...d, title: d.title.trim() };
      if (existing) {
        await act((b) => b.saveRide(draft, null, existing.id), { type: 'ride_updated', rideId: existing.id });
        router.back();
      } else {
        const ids = await act(
          (b) => b.saveRide(draft, null, undefined, weeks),
          (ids) => ({ type: 'ride_created', rideId: ids[0] }),
        );
        router.replace({ pathname: '/ride/[id]', params: { id: ids[0] } });
      }
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const leg = (l: Leg) => {
    const isDrop = l === 'dropoff';
    const timeKey = isDrop ? 'dropoff_time' : 'pickup_time';
    const locKey = isDrop ? 'dropoff_location' : 'pickup_location';
    const drvKey = isDrop ? 'dropoff_driver_id' : 'pickup_driver_id';
    const seatKey = isDrop ? 'dropoff_seats' : 'pickup_seats';
    const on = d[timeKey] !== null;
    return (
      <Card style={{ borderTopWidth: 4, borderTopColor: isDrop ? colors.teal : colors.orange }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T w="heavy" size={17}>
            {isDrop ? 'Drop off' : 'Pick up'}
          </T>
          <Toggle label={isDrop ? 'Include drop off' : 'Include pick up'} on={on} onPress={() => set(timeKey, on ? null : isDrop ? '07:40' : '15:10')} />
        </View>
        {on ? (
          <>
            <TimeField label="Time" value={d[timeKey]} onChange={(v) => set(timeKey, v)} />
            <PlaceField label="Where" value={d[locKey]} onChange={(v) => set(locKey, v)} data={data} />
            {d[locKey].trim() ? (
              <Button kind="ghost" label="Check it on the map" onPress={() => navigateTo(d[locKey])} style={{ alignSelf: 'flex-start', minHeight: 40 }} />
            ) : null}
            {!isDrop && d.dropoff_location && d.pickup_location !== d.dropoff_location ? (
              <Button kind="ghost" label="Same place as drop off" onPress={() => set('pickup_location', d.dropoff_location)} style={{ alignSelf: 'flex-start' }} />
            ) : null}
            <DriverPicker data={data} value={d[drvKey]} onChange={(v) => set(drvKey, v)} />
            <SeatsPicker value={d[seatKey] ?? null} riders={d.passenger_ids.length} onChange={(v) => set(seatKey, v)} />
          </>
        ) : (
          <T color={colors.muted}>No {isDrop ? 'drop off' : 'pick up'} for this ride.</T>
        )}
      </Card>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: existing ? 'Edit ride' : 'New ride' }} />
      <Screen>
        {!existing ? (
          <View>
            <Label>Quick start</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {QUICK.map((q) => (
                <Chip
                  key={q.label}
                  label={q.label}
                  on={d.title === q.title && d.kind === q.kind}
                  onPress={() => setD((p) => ({ ...p, title: q.title, kind: q.kind, dropoff_time: q.drop, pickup_time: q.pick }))}
                />
              ))}
            </View>
          </View>
        ) : null}
        <Field label="Title" placeholder="Volleyball practice" value={d.title} onChangeText={(v) => set('title', v)} />
        <View>
          <Label>Kind</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(kindStyle) as RideKind[]).map((k) => (
              <Chip key={k} label={kindStyle[k].label} on={d.kind === k} onPress={() => set('kind', k)} />
            ))}
          </View>
        </View>
        <DateField label="Date" value={d.date} onChange={(v) => set('date', v)} />
        {!existing ? (
          <View>
            <Label>Repeat every week</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[1, 2, 4, 8, 12].map((n) => (
                <Chip key={n} label={n === 1 ? 'Just once' : `${n} weeks`} on={weeks === n} onPress={() => setWeeks(n)} />
              ))}
            </View>
          </View>
        ) : null}

        {leg('dropoff')}
        {leg('pickup')}

        <Card>
          <T w="heavy" size={17}>
            Riders
          </T>
          {data.families.map((f) => {
            const kids = data.kids.filter((k) => k.family_id === f.id);
            if (!kids.length) return null;
            return (
              <View key={f.id} style={{ gap: 6 }}>
                <T w="bold" size={13} color={colors.muted}>
                  {f.name} family
                </T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {kids.map((k) => (
                    <Chip key={k.id} label={k.name} on={d.passenger_ids.includes(k.id)} onPress={() => toggleKid(k.id)} color={f.color} />
                  ))}
                </View>
              </View>
            );
          })}
          {data.kids.length === 0 ? <T color={colors.muted}>Add kids on the Families tab first.</T> : null}
        </Card>

        <Field
          label="Notes for drivers"
          placeholder="Gate code, booster seats, who sits where…"
          multiline
          value={d.notes_drivers}
          onChangeText={(v) => set('notes_drivers', v)}
        />
        <Field
          label="Notes for riders and parents"
          placeholder="Bring knee pads, snack, overnight bag…"
          multiline
          value={d.notes_passengers}
          onChangeText={(v) => set('notes_passengers', v)}
        />
        <Button label={existing ? 'Save changes' : weeks > 1 ? `Create ${weeks} rides` : 'Create ride'} onPress={save} busy={saving} />
      </Screen>
    </KeyboardAvoidingView>
  );
}
