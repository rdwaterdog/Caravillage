import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { prettyDate, prettyTime } from '@/lib/dates';
import { adultName, carsFor, kidsLabel, lastEvent, seatCheck } from '@/lib/logic';
import { cardShadow, colors } from '@/lib/theme';
import type { GroupData, Leg, Ride } from '@/lib/types';
import { KindBadge, T } from './ui';

function LegBox({ data, ride, leg }: { data: GroupData; ride: Ride; leg: Leg }) {
  const time = leg === 'dropoff' ? ride.dropoff_time : ride.pickup_time;
  const driverId = leg === 'dropoff' ? ride.dropoff_driver_id : ride.pickup_driver_id;
  const isDrop = leg === 'dropoff';
  const ev = lastEvent(data, ride.id, leg);
  const extraCars = carsFor(data, ride, leg).length - 1;
  const { short } = seatCheck(data, ride, leg);
  const status = ev ? { on_the_way: 'Driver on the way', arrived: 'Driver is here', picked_up: 'Riding now', dropped_off: 'Done' }[ev.kind] : null;
  return (
    <View style={{ flex: 1, backgroundColor: isDrop ? colors.tealTint : colors.orangeTint, borderRadius: 12, padding: 10, gap: 2 }}>
      <T w="heavy" size={11} color={isDrop ? colors.teal : colors.orange} style={{ letterSpacing: 0.5, textTransform: 'uppercase' }}>
        {isDrop ? 'Drop off' : 'Pick up'} {prettyTime(time)}
      </T>
      {time ? (
        <T w="bold" size={14} color={driverId ? colors.text : colors.warn}>
          {adultName(data, driverId) ?? 'Needs a driver'}
          {extraCars > 0 ? ` +${extraCars} car${extraCars > 1 ? 's' : ''}` : ''}
        </T>
      ) : (
        <T size={14} color={colors.muted}>
          None
        </T>
      )}
      {time && short > 0 ? (
        <T w="bold" size={12} color={colors.warn}>
          Needs {short} more seat{short > 1 ? 's' : ''}
        </T>
      ) : null}
      {status ? (
        <T w="bold" size={12} color={colors.muted}>
          {status}
        </T>
      ) : null}
    </View>
  );
}

export function RideCard({ data, ride, showDate = true }: { data: GroupData; ride: Ride; showDate?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${ride.title}, ${prettyDate(ride.date)}`}
      onPress={() => router.push({ pathname: '/ride/[id]', params: { id: ride.id } })}
      style={({ pressed }) => ({
        backgroundColor: '#fff',
        borderRadius: 18,
        padding: 16,
        gap: 10,
        opacity: pressed ? 0.85 : 1,
        ...cardShadow,
      })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <KindBadge kind={ride.kind} />
        {showDate ? (
          <T w="bold" size={13} color={colors.muted}>
            {prettyDate(ride.date)}
          </T>
        ) : null}
      </View>
      <T w="heavy" size={18} color={colors.textStrong}>
        {ride.title}
      </T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <LegBox data={data} ride={ride} leg="dropoff" />
        <LegBox data={data} ride={ride} leg="pickup" />
      </View>
      <T size={13} color={colors.muted}>
        {kidsLabel(data, ride)}
      </T>
    </Pressable>
  );
}
