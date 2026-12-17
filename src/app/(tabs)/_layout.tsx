import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { colors, fonts } from '@/lib/theme';

export default function TabsLayout() {
  const { loading, data, error, isKid } = useData();

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.teal} size="large" />
      </View>
    );
  }
  if (error && !data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.bg }}>
        <T w="heavy" size={18}>Couldn’t load your carpool</T>
        <T color={colors.muted} style={{ textAlign: 'center', marginTop: 6 }}>{error}</T>
      </View>
    );
  }
  if (!data) return <Redirect href="/welcome" />;

  const icon = (name: keyof typeof Ionicons.glyphMap) =>
    function TabIcon({ color, size }: { color: unknown; size: number }) {
      return <Ionicons name={name} color={color as string} size={size} />;
    };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.teal,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 11 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: isKid ? 'My rides' : 'Rides', tabBarIcon: icon('car-outline') }} />
      {/* Kids' phones only get their rides and alerts. */}
      <Tabs.Screen name="calendar" options={{ title: 'Calendar', tabBarIcon: icon('calendar-outline'), href: isKid ? null : undefined }} />
      <Tabs.Screen name="families" options={{ title: 'Families', tabBarIcon: icon('people-outline'), href: isKid ? null : undefined }} />
      <Tabs.Screen name="alerts" options={{ title: 'Alerts', tabBarIcon: icon('notifications-outline') }} />
    </Tabs>
  );
}
