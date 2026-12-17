import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { KidRides } from '@/components/KidViews';
import { RideCard } from '@/components/RideCard';
import { Avatar, Empty, Screen, Segmented, T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { prettyDate, today } from '@/lib/dates';
import { isFamilyRide, sortRides, seatCheck } from '@/lib/logic';
import { colors } from '@/lib/theme';

export default function RidesTab() {
  const { isKid } = useData();
  return isKid ? <KidRides /> : <RidesScreen />;
}

function RidesScreen() {
  const { data, me, myFamilyId, backend } = useData();
  const [scope, setScope] = useState<'mine' | 'all' | 'open'>('mine');

  const groups = useMemo(() => {
    if (!data) return [];
    const t = today();
    let rides = sortRides(data.rides.filter((r) => r.date >= t));
    if (scope === 'mine') rides = rides.filter((r) => isFamilyRide(data, r, myFamilyId));
    if (scope === 'open')
      rides = rides.filter(
        (r) =>
          (r.dropoff_time && (!r.dropoff_driver_id || seatCheck(data, r, 'dropoff').short > 0)) ||
          (r.pickup_time && (!r.pickup_driver_id || seatCheck(data, r, 'pickup').short > 0)),
      );
    const byDate = new Map<string, typeof rides>();
    rides.forEach((r) => byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]));
    return [...byDate.entries()].slice(0, 21);
  }, [data, scope, myFamilyId]);

  if (!data) return null;
  const myColor = data.families.find((f) => f.id === myFamilyId)?.color;

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T w="bold" size={13} color={colors.muted}>
              {data.group.name}
            </T>
            <T w="heavy" size={26}>
              Upcoming rides
            </T>
          </View>
          {me ? <Avatar name={me.name} color={myColor} size={44} /> : null}
        </View>
        {backend.mode === 'demo' ? (
          <View style={{ backgroundColor: colors.chipBg, borderRadius: 10, padding: 10 }}>
            <T size={12} color={colors.muted}>
              Demo mode: these families and rides are made up and only live on this phone. Connect Supabase to share
              rides between families.
            </T>
          </View>
        ) : null}
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'mine', label: 'My family' },
            { value: 'all', label: 'Everyone' },
            { value: 'open', label: 'Need driver' },
          ]}
        />
        {groups.length === 0 ? (
          <Empty
            title={scope === 'open' ? 'Every ride has a driver' : 'No rides coming up'}
            body={scope === 'open' ? 'Nice work, crew.' : 'Tap the + button to add one.'}
          />
        ) : (
          groups.map(([date, rides]) => (
            <View key={date} style={{ gap: 10 }}>
              <T w="heavy" size={14} color={colors.muted} style={{ marginTop: 4 }}>
                {prettyDate(date)}
              </T>
              {rides.map((r) => (
                <RideCard key={r.id} data={data} ride={r} showDate={false} />
              ))}
            </View>
          ))
        )}
        <View style={{ height: 70 }} />
      </Screen>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New ride"
        onPress={() => router.push('/ride/new')}
        style={({ pressed }) => ({
          position: 'absolute',
          right: 20,
          bottom: 20,
          width: 60,
          height: 60,
          borderRadius: 30,
          backgroundColor: pressed ? colors.tealDark : colors.teal,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOpacity: 0.2,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 3 },
          elevation: 5,
        })}
      >
        <Ionicons name="add" size={32} color="#fff" />
      </Pressable>
    </View>
  );
}

