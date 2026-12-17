import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Avatar, Button, Card, Empty, Screen, Segmented, T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { fairShare, periodStart, type SharePeriod } from '@/lib/fairShare';
import { colors } from '@/lib/theme';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Bar({ value, max, color, outline }: { value: number; max: number; color: string; outline?: boolean }) {
  const pct = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <View style={{ height: 12, backgroundColor: colors.chipBg, borderRadius: 6, overflow: 'hidden' }}>
      <View
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: 6,
          backgroundColor: outline ? 'transparent' : color,
          borderWidth: outline ? 2 : 0,
          borderColor: color,
        }}
      />
    </View>
  );
}

export default function FairShareReport() {
  const { data, myFamilyId } = useData();
  const [period, setPeriod] = useState<SharePeriod>('30');
  const report = useMemo(() => (data ? fairShare(data, periodStart(period)) : null), [data, period]);
  if (!data || !report) return null;

  const max = Math.max(1, ...report.families.flatMap((f) => [f.driven, f.fair]));
  const behind = report.families.filter((f) => f.balance <= -1);
  const most = behind[0];

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Fair share' }} />
      <T size={15} color={colors.text}>
        Who has driven, compared with each family’s fair share. A family’s share grows with how many of its kids ride.
      </T>
      <Segmented
        value={period}
        onChange={setPeriod}
        options={[
          { value: '30', label: '30 days' },
          { value: '90', label: '90 days' },
          { value: 'school', label: 'School year' },
        ]}
      />

      {report.trips === 0 ? (
        <Empty title="No trips driven yet" body="Once rides have happened, you'll see who drove and who is due a turn." />
      ) : (
        <>
          <Card style={{ backgroundColor: most ? '#FEF3C7' : colors.tealTint }}>
            <T w="heavy" size={17} color={most ? colors.warn : colors.teal}>
              {most
                ? `${most.familyId === myFamilyId ? 'Your family is' : `The ${most.name} family is`} ${fmt(-most.balance)} trip${-most.balance === 1 ? '' : 's'} behind`
                : 'The driving is nicely shared'}
            </T>
            <T size={14} color={colors.text}>
              {most
                ? `Next time a ride needs a driver, it's a good turn for the ${most.name}s.`
                : `Every family is within one trip of its fair share. ${report.trips} trips driven in this period.`}
            </T>
            {report.openSoon > 0 ? (
              <Button
                kind="secondary"
                label={`${report.openSoon} ride${report.openSoon === 1 ? ' needs' : 's need'} a driver in the next 2 weeks`}
                onPress={() => router.navigate('/')}
              />
            ) : null}
          </Card>

          {report.families.map((f) => {
            const mine = f.familyId === myFamilyId;
            const tone = f.balance <= -1 ? colors.warn : f.balance >= 1 ? colors.teal : colors.muted;
            const word = f.balance <= -1 ? `${fmt(-f.balance)} behind` : f.balance >= 1 ? `${fmt(f.balance)} ahead` : 'right on track';
            return (
              <Card key={f.familyId}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Avatar name={f.name} size={34} color={f.color} />
                  <T w="heavy" size={17} style={{ flex: 1 }}>
                    {f.name}
                    {mine ? ' (you)' : ''}
                  </T>
                  <T w="heavy" size={14} color={tone}>
                    {word}
                  </T>
                </View>
                <View style={{ gap: 4 }}>
                  <T size={13} w="bold" color={colors.muted}>
                    Drove {f.driven} trip{f.driven === 1 ? '' : 's'}
                  </T>
                  <Bar value={f.driven} max={max} color={f.color} />
                  <T size={13} w="bold" color={colors.muted}>
                    Fair share {fmt(f.fair)}
                  </T>
                  <Bar value={f.fair} max={max} color={f.color} outline />
                </View>
                <T size={13} color={colors.text}>
                  {f.adults.map((a) => `${a.name.split(' ')[0]} ${a.driven}`).join('  ·  ')}
                  {f.upcoming ? `   |   ${f.upcoming} coming up` : ''}
                </T>
              </Card>
            );
          })}
          <T size={12} color={colors.muted}>
            A trip is one car for one drop off or pick up. Each trip is shared between the families whose kids rode in that car.
          </T>
        </>
      )}
    </Screen>
  );
}
