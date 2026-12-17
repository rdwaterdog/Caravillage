import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, Pressable, View } from 'react-native';
import { useData } from '@/lib/DataContext';
import { prettyDate, prettyTime, today } from '@/lib/dates';
import { adultName, carsFor, driverForKid, eventLabel, kidsOf, legLabel, legPlace, legTime, sortRides } from '@/lib/logic';
import { cardShadow, colors } from '@/lib/theme';
import type { GroupData, Kid, Leg, Ride } from '@/lib/types';
import { Avatar, Button, Card, Chip, Empty, KindBadge, Screen, T } from './ui';

/** The latest status for the car this kid rides in on a leg. */
function kidStatus(data: GroupData, ride: Ride, leg: Leg, kid: Kid) {
  const cars = carsFor(data, ride, leg);
  const driverId = driverForKid(data, ride, leg, kid.id);
  return data.events
    .filter((e) => e.ride_id === ride.id && e.leg === leg && (cars.length === 1 || e.by_adult_id === driverId))
    .sort((a, b) => a.at.localeCompare(b.at))
    .at(-1);
}

function statusText(data: GroupData, ride: Ride, leg: Leg, kid: Kid): { text: string; color: string } | null {
  const ev = kidStatus(data, ride, leg, kid);
  if (!ev) return null;
  if (ev.kind === 'on_the_way') {
    const left = ev.eta_minutes ? Math.round(ev.eta_minutes - (Date.now() - new Date(ev.at).getTime()) / 60_000) : null;
    return {
      text: left !== null && left > 0 ? `On the way: about ${left} min` : 'On the way: almost there',
      color: colors.orange,
    };
  }
  if (ev.kind === 'arrived') return { text: 'Your ride is here!', color: colors.teal };
  return { text: eventLabel[ev.kind], color: colors.muted };
}

/** Rides list for a kid's own phone: just their rides, nothing to change. */
export function KidRides() {
  const { data, meKid, backend, setDemoMe } = useData();
  if (!data || !meKid) return null;
  const fam = data.families.find((f) => f.id === meKid.family_id);
  const rides = sortRides(data.rides.filter((r) => r.date >= today() && r.passenger_ids.includes(meKid.id))).slice(0, 30);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T w="bold" size={13} color={colors.muted}>
            {data.group.name}
          </T>
          <T w="heavy" size={26}>
            Hi {meKid.name.split(' ')[0]}! Your rides
          </T>
        </View>
        <Avatar name={meKid.name} color={fam?.color} size={44} />
      </View>
      {backend.mode === 'demo' && setDemoMe ? (
        <View style={{ backgroundColor: colors.chipBg, borderRadius: 10, padding: 10, gap: 6 }}>
          <T size={12} color={colors.muted}>
            Demo: you’re seeing {meKid.name}’s phone. Kids can see their rides and get alerts, but can’t add or change rides.
          </T>
          <Button
            kind="secondary"
            label="Back to the parent view"
            onPress={() => setDemoMe(data.adults.find((a) => a.family_id === meKid.family_id)?.id ?? data.adults[0].id)}
          />
        </View>
      ) : null}
      {rides.length === 0 ? (
        <Empty title="No rides coming up" body="When a parent adds you to a ride, it shows up here." />
      ) : (
        rides.map((r) => <KidRideCard key={r.id} data={data} ride={r} kid={meKid} />)
      )}
    </Screen>
  );
}

function KidRideCard({ data, ride, kid }: { data: GroupData; ride: Ride; kid: Kid }) {
  const legs = (['dropoff', 'pickup'] as Leg[]).filter((l) => legTime(ride, l));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${ride.title}, ${prettyDate(ride.date)}`}
      onPress={() => router.push({ pathname: '/ride/[id]', params: { id: ride.id } })}
      style={({ pressed }) => ({ backgroundColor: '#fff', borderRadius: 18, padding: 16, gap: 8, opacity: pressed ? 0.85 : 1, ...cardShadow })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <KindBadge kind={ride.kind} />
        <T w="bold" size={13} color={colors.muted}>
          {prettyDate(ride.date)}
        </T>
      </View>
      <T w="heavy" size={18} color={colors.textStrong}>
        {ride.title}
      </T>
      {legs.map((leg) => {
        const driver = adultName(data, driverForKid(data, ride, leg, kid.id));
        const status = statusText(data, ride, leg, kid);
        return (
          <View key={leg} style={{ gap: 1 }}>
            <T w="bold" size={14}>
              {legLabel(leg)} {prettyTime(legTime(ride, leg))}: {driver ?? 'driver not picked yet'}
            </T>
            {status ? (
              <T w="heavy" size={13} color={status.color}>
                {status.text}
              </T>
            ) : null}
          </View>
        );
      })}
    </Pressable>
  );
}

/** One ride, as a kid sees it: who's driving, when, where, and whether they're on the way. */
export function KidRideDetail({ ride }: { ride: Ride }) {
  const { data, meKid } = useData();
  if (!data || !meKid) return null;
  const others = kidsOf(data, ride).filter((k) => k.id !== meKid.id);

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <KindBadge kind={ride.kind} />
        <T w="heavy" size={26}>
          {ride.title}
        </T>
        <T w="bold" size={15} color="#374151">
          {prettyDate(ride.date)}
        </T>
      </View>

      {(['dropoff', 'pickup'] as Leg[]).map((leg) => {
        const time = legTime(ride, leg);
        if (!time) return null;
        const where = legPlace(ride, leg);
        const driverId = driverForKid(data, ride, leg, meKid.id);
        const driver = data.adults.find((a) => a.id === driverId);
        const fam = data.families.find((f) => f.id === driver?.family_id);
        const status = statusText(data, ride, leg, meKid);
        const isDrop = leg === 'dropoff';
        return (
          <Card key={leg} style={{ borderTopWidth: 4, borderTopColor: isDrop ? colors.teal : colors.orange }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T w="heavy" size={13} color={isDrop ? colors.teal : colors.orange} style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {legLabel(leg)}
              </T>
              <T w="heavy" size={20}>
                {prettyTime(time)}
              </T>
            </View>
            {where ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Ionicons name="location-outline" size={18} color={colors.muted} />
                <T size={15} style={{ flex: 1 }}>
                  {where}
                </T>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {driver ? <Avatar name={driver.name} size={40} color={fam?.color} /> : null}
              <View style={{ flex: 1 }}>
                <T size={12} w="bold" color={colors.muted}>
                  Your driver
                </T>
                <T w="heavy" size={17} color={driver ? colors.text : colors.warn}>
                  {driver?.name ?? 'Not picked yet'}
                </T>
              </View>
              {driver?.phone ? (
                <Button
                  kind="secondary"
                  label="Call"
                  onPress={() => Linking.openURL(`tel:${driver.phone}`)}
                  icon={<Ionicons name="call" size={16} color={colors.teal} />}
                  style={{ minHeight: 40, paddingHorizontal: 12 }}
                />
              ) : null}
            </View>
            {status ? (
              <View style={{ backgroundColor: status.color === colors.muted ? colors.chipBg : colors.tealTint, borderRadius: 12, padding: 10 }}>
                <T w="heavy" size={16} color={status.color}>
                  {status.text}
                </T>
              </View>
            ) : null}
          </Card>
        );
      })}

      {others.length ? (
        <Card>
          <T w="heavy" size={16}>
            Riding with you
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {others.map((k) => (
              <Chip key={k.id} label={k.name} on={false} onPress={() => {}} color={data.families.find((f) => f.id === k.family_id)?.color} />
            ))}
          </View>
        </Card>
      ) : null}

      {ride.notes_passengers ? (
        <Card>
          <T w="heavy" size={14} color={colors.orange}>
            Notes for riders
          </T>
          <T size={15}>{ride.notes_passengers}</T>
        </Card>
      ) : null}

      <T size={13} color={colors.muted} style={{ textAlign: 'center' }}>
        Need a change? Ask a parent to update the ride.
      </T>
    </Screen>
  );
}
