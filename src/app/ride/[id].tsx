import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/lib/dialog';
import { KidRideDetail } from '@/components/KidViews';
import { Avatar, Button, Card, Chip, Empty, KindBadge, Screen, T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { prettyDate, prettyTime } from '@/lib/dates';
import { addToGoogleCalendarUrl, openUrl } from '@/lib/calendarSync';
import { adultName, carOfDriver, eventLabel, carsFor, kidsOf, legDriver, legLabel, legPlace, legTime, seatCheck, type CarView } from '@/lib/logic';
import { navigateTo } from '@/lib/maps';
import { colors } from '@/lib/theme';
import type { GroupData, Leg, Ride, RideEventKind } from '@/lib/types';

const SEAT_CHOICES = [1, 2, 3, 4, 5, 6, 7];

function SeatPicker({ value, onPick }: { value: number | null; onPick: (n: number) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <T size={13} w="bold" color={colors.muted}>
        Open seats for kids
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {SEAT_CHOICES.map((n) => (
          <Chip key={n} label={String(n)} on={value === n} onPress={() => onPick(n)} />
        ))}
      </View>
    </View>
  );
}

/** One car on a leg: driver, seats and who rides in it. */
function CarRow({ data, ride, leg, car, many }: { data: GroupData; ride: Ride; leg: Leg; car: CarView; many: boolean }) {
  const { me, act } = useData();
  const [open, setOpen] = useState<null | 'driver' | 'seats' | 'riders'>(null);
  const toggle = (k: 'driver' | 'seats' | 'riders') => setOpen((o) => (o === k ? null : k));
  const famColor = (adultId: string | null) =>
    data.families.find((f) => f.id === data.adults.find((a) => a.id === adultId)?.family_id)?.color;
  const extra = data.cars.find((c) => c.id === car.id);
  const riders = kidsOf(data, ride);
  const last = many && car.driverId ? data.events.filter((e) => e.ride_id === ride.id && e.leg === leg && e.by_adult_id === car.driverId).at(-1) : undefined;

  const run = async (fn: Parameters<typeof act>[0], trigger?: Parameters<typeof act>[1]) => {
    try {
      await act(fn, trigger);
    } catch (e) {
      Alert.alert('Could not save', String(e));
    }
  };
  const setDriver = (id: string | null) =>
    run(
      (b) => (car.isMain ? b.setDriver(ride.id, leg, id) : b.updateCar(car.id, { driver_id: id })),
      id ? { type: 'driver_assigned', rideId: ride.id, leg, adultId: id } : undefined,
    ).then(() => setOpen(null));
  const setSeats = (n: number) =>
    run((b) => (car.isMain ? b.setSeats(ride.id, leg, n) : b.updateCar(car.id, { seats: n }))).then(() => setOpen(null));
  const toggleKid = (kidId: string) => {
    // Moving a kid into this car takes them out of any other extra car on this leg.
    const others = data.cars.filter((c) => c.ride_id === ride.id && c.leg === leg && c.id !== car.id && c.kid_ids.includes(kidId));
    const inHere = car.kids.some((k) => k.id === kidId);
    return run(async (b) => {
      for (const o of others) await b.updateCar(o.id, { kid_ids: o.kid_ids.filter((k) => k !== kidId) });
      if (extra) await b.updateCar(extra.id, { kid_ids: inHere ? extra.kid_ids.filter((k) => k !== kidId) : [...extra.kid_ids, kidId] });
    });
  };
  const remove = () =>
    Alert.alert('Remove this car?', 'Its riders go back to the main car.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run((b) => b.removeCar(car.id)) },
    ]);

  const full = car.seats !== null && car.kids.length > car.seats;
  const seatText =
    car.seats === null ? 'Seats not set' : `${car.kids.length} of ${car.seats} seat${car.seats === 1 ? '' : 's'} used`;

  return (
    <View style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.chipBg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {car.driverId ? <Avatar name={adultName(data, car.driverId) ?? '?'} size={36} color={famColor(car.driverId)} /> : null}
        <View style={{ flex: 1 }}>
          <T size={12} w="bold" color={colors.muted}>
            {many ? (car.isMain ? 'Car 1 driver' : 'Extra car driver') : 'Driver'}
          </T>
          <T w="heavy" size={16} color={car.driverId ? colors.text : colors.warn}>
            {adultName(data, car.driverId) ?? 'Needs a driver'}
          </T>
          <T size={13} w="bold" color={full ? colors.danger : colors.muted}>
            {seatText}
            {full ? ': too many riders!' : ''}
            {last ? `  ·  ${eventLabel[last.kind]}` : ''}
          </T>
        </View>
        <Button kind="ghost" label={open === 'driver' ? 'Close' : 'Change'} onPress={() => toggle('driver')} />
      </View>
      {many && car.kids.length ? (
        <T size={14} color={colors.text}>
          Riding: {car.kids.map((k) => k.name).join(', ')}
        </T>
      ) : null}
      {!car.driverId && me && open !== 'driver' ? <Button label="I'll drive" onPress={() => setDriver(me.id)} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label={car.seats === null ? 'Set seats' : 'Seats'} on={open === 'seats'} onPress={() => toggle('seats')} />
        {!car.isMain ? <Chip label="Choose riders" on={open === 'riders'} onPress={() => toggle('riders')} /> : null}
        {!car.isMain ? <Chip label="Remove car" on={false} onPress={remove} color={colors.danger} /> : null}
      </View>
      {open === 'driver' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {data.adults.map((a) => (
            <Chip key={a.id} label={a.name} on={a.id === car.driverId} onPress={() => setDriver(a.id)} />
          ))}
          {car.driverId ? <Chip label="No driver yet" on={false} onPress={() => setDriver(null)} /> : null}
        </View>
      ) : null}
      {open === 'seats' ? <SeatPicker value={car.seats} onPick={setSeats} /> : null}
      {open === 'riders' ? (
        <View style={{ gap: 6 }}>
          <T size={13} w="bold" color={colors.muted}>
            Tap kids to put them in this car. The rest ride with {adultName(data, legDriver(ride, leg)) ?? 'car 1'}.
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {riders.map((k) => (
              <Chip
                key={k.id}
                label={k.name}
                on={car.kids.some((x) => x.id === k.id)}
                onPress={() => toggleKid(k.id)}
                color={data.families.find((f) => f.id === k.family_id)?.color}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function LegCard({ data, ride, leg }: { data: GroupData; ride: Ride; leg: Leg }) {
  const { me, act } = useData();
  const [busy, setBusy] = useState<string | null>(null);
  const [etaOpen, setEtaOpen] = useState(false);
  const time = legTime(ride, leg);
  const where = legPlace(ride, leg);
  const isDrop = leg === 'dropoff';
  const cars = carsFor(data, ride, leg);
  const many = cars.length > 1;
  const seats = seatCheck(data, ride, leg);
  // With several cars each driver marks their own car. With one car anyone can mark it.
  const myCar = carOfDriver(data, ride, leg, me?.id);
  const actingCar = myCar ?? (many ? null : cars[0]);
  const events = data.events
    .filter((e) => e.ride_id === ride.id && e.leg === leg && (!many || e.by_adult_id === actingCar?.driverId))
    .sort((a, b) => a.at.localeCompare(b.at));
  const done = new Set(events.map((e) => e.kind));

  if (!time) return null;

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
        byAdultId: me?.id ?? null,
      });
    } catch (e) {
      Alert.alert('Could not save', String(e));
    } finally {
      setBusy(null);
    }
  };

  const addCar = async () => {
    if (!me) return;
    setBusy('car');
    try {
      // Fill the new car with the riders who don't fit in the cars already there.
      const overflow = cars.flatMap((c) => (c.seats === null ? [] : c.kids.slice(c.seats)));
      const newSeats = 4;
      const moving = overflow.slice(0, newSeats).map((k) => k.id);
      await act(
        async (b) => {
          const car = await b.addCar(ride.id, leg, me.id, newSeats);
          for (const c of data.cars.filter((x) => x.ride_id === ride.id && x.leg === leg)) {
            const keep = c.kid_ids.filter((k) => !moving.includes(k));
            if (keep.length !== c.kid_ids.length) await b.updateCar(c.id, { kid_ids: keep });
          }
          if (moving.length) await b.updateCar(car.id, { kid_ids: moving });
          return car;
        },
        { type: 'driver_assigned', rideId: ride.id, leg, adultId: me.id },
      );
    } catch (e) {
      Alert.alert('Could not add a car', String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card style={{ borderTopWidth: 4, borderTopColor: isDrop ? colors.teal : colors.orange }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T w="heavy" size={13} color={isDrop ? colors.teal : colors.orange} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {legLabel(leg)}
          {many ? `  ·  ${cars.length} cars` : ''}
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

      <Button
        kind="ghost"
        label="Add to my calendar"
        onPress={() => {
          const url = addToGoogleCalendarUrl(data, ride, leg);
          if (url) openUrl(url);
        }}
        icon={<Ionicons name="calendar-outline" size={16} color={colors.teal} />}
        style={{ alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 4 }}
      />

      {seats.short > 0 ? (
        <View style={{ backgroundColor: '#FEF3C7', borderRadius: 12, padding: 10, gap: 4 }}>
          <T w="heavy" size={14} color={colors.warn}>
            {seats.riders} riders, {seats.seats} seats: needs {seats.short} more seat{seats.short === 1 ? '' : 's'}
          </T>
          <T size={13} color={colors.text}>
            Can someone take another car? Tap “Add a car” below.
          </T>
        </View>
      ) : null}

      {cars.map((c) => (
        <CarRow key={c.id} data={data} ride={ride} leg={leg} car={c} many={many} />
      ))}

      {me && cars[0].driverId && !myCar ? (
        <Button
          kind="secondary"
          label="Add a car: I'll drive too"
          onPress={addCar}
          busy={busy === 'car'}
          icon={<Ionicons name="add-circle-outline" size={18} color={colors.teal} />}
        />
      ) : null}

      {actingCar ? (
        <>
          {many ? (
            <T size={13} w="bold" color={colors.muted}>
              Your car ({actingCar.kids.map((k) => k.name).join(', ') || 'no riders'}):
            </T>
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
          {!done.has('picked_up') ? (
            <Button
              kind={done.has('arrived') ? 'secondary' : 'primary'}
              label={done.has('arrived') ? "I'm here ✓ (send again)" : "I'm here: tell them to come out"}
              onPress={() => mark('arrived')}
              busy={busy === 'arrived'}
              icon={<Ionicons name="flag" size={18} color={done.has('arrived') ? colors.teal : '#fff'} />}
            />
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
        </>
      ) : (
        <T size={13} color={colors.muted}>
          Each driver marks their own car as picked up and dropped off.
        </T>
      )}
      {events.map((e) => (
        <T key={e.id} size={13} color={colors.muted}>
          {e.kind === 'on_the_way' ? `On the way${e.eta_minutes ? ` (about ${e.eta_minutes} min)` : ''}` : eventLabel[e.kind]}{' '}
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
  const { data, act, isKid } = useData();
  const ride = data?.rides.find((r) => r.id === id);

  if (!data || !ride) {
    return (
      <Screen>
        <Empty title="Ride not found" body="It may have been deleted." />
      </Screen>
    );
  }

  if (isKid) return <KidRideDetail ride={ride} />;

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
