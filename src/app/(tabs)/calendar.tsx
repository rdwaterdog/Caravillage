import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { RideCard } from '@/components/RideCard';
import { Button, Empty, Screen, Segmented, T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { addDays, dayName, dayNum, monthRange, prettyDate, today, weekStart } from '@/lib/dates';
import { isFamilyRide, sortRides } from '@/lib/logic';
import { colors } from '@/lib/theme';

export default function CalendarScreen() {
  const { data, myFamilyId } = useData();
  const [scope, setScope] = useState<'family' | 'group'>('family');
  const [week, setWeek] = useState(weekStart(today()));
  const [day, setDay] = useState(today());

  const rides = useMemo(() => {
    if (!data) return [];
    const all = sortRides(data.rides);
    return scope === 'family' ? all.filter((r) => isFamilyRide(data, r, myFamilyId)) : all;
  }, [data, scope, myFamilyId]);

  if (!data) return null;
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const count = (d: string) => rides.filter((r) => r.date === d).length;
  const dayRides = rides.filter((r) => r.date === day);
  const moveWeek = (n: number) => {
    const w = addDays(week, 7 * n);
    setWeek(w);
    setDay(w);
  };

  return (
    <Screen>
      <T w="heavy" size={26}>
        Calendar
      </T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          kind="secondary"
          style={{ flex: 1 }}
          label="Sync to my calendar"
          onPress={() => router.push('/calendar-sync')}
          icon={<Ionicons name="sync" size={16} color={colors.teal} />}
        />
        <Button
          kind="secondary"
          style={{ flex: 1 }}
          label="Fair share"
          onPress={() => router.push('/report')}
          icon={<Ionicons name="stats-chart" size={16} color={colors.teal} />}
        />
      </View>
      <Segmented
        value={scope}
        onChange={setScope}
        options={[
          { value: 'family', label: 'My family' },
          { value: 'group', label: 'Whole group' },
        ]}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous week" onPress={() => moveWeek(-1)} hitSlop={10} style={{ padding: 8 }}>
          <Ionicons name="chevron-back" size={22} color={colors.teal} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Jump to this week" onPress={() => { setWeek(weekStart(today())); setDay(today()); }}>
          <T w="heavy" size={16}>
            {monthRange(week)}
          </T>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next week" onPress={() => moveWeek(1)} hitSlop={10} style={{ padding: 8 }}>
          <Ionicons name="chevron-forward" size={22} color={colors.teal} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {days.map((d) => {
          const n = count(d);
          const sel = d === day;
          return (
            <Pressable
              key={d}
              accessibilityRole="button"
              accessibilityLabel={`${prettyDate(d)}, ${n} rides`}
              accessibilityState={{ selected: sel }}
              onPress={() => setDay(d)}
              style={{
                flex: 1,
                alignItems: 'center',
                paddingVertical: 8,
                borderRadius: 12,
                backgroundColor: sel ? colors.teal : '#fff',
                borderWidth: d === today() && !sel ? 1.5 : 0,
                borderColor: colors.teal,
                gap: 2,
              }}
            >
              <T w="bold" size={11} color={sel ? '#fff' : colors.muted}>
                {dayName(d)}
              </T>
              <T w="heavy" size={17} color={sel ? '#fff' : colors.text}>
                {dayNum(d)}
              </T>
              <View style={{ flexDirection: 'row', gap: 2, height: 6 }}>
                {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                  <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: sel ? '#fff' : colors.teal }} />
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>
      <T w="heavy" size={14} color={colors.muted}>
        {prettyDate(day)}
      </T>
      {dayRides.length === 0 ? (
        <Empty title="Nothing this day" body={scope === 'family' ? 'Switch to Whole group to see other families.' : undefined} />
      ) : (
        dayRides.map((r) => <RideCard key={r.id} data={data} ride={r} showDate={false} />)
      )}
    </Screen>
  );
}
