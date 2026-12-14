import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';
import { uid } from '@/lib/dates';
import { recentPlaces, searchPlaces, usingGoogle, warmUpLocation, type PlaceSuggestion } from '@/lib/places';
import { colors, fonts } from '@/lib/theme';
import type { GroupData } from '@/lib/types';
import { Label, T } from './ui';

/** "Where" box that suggests places as you type (Google Maps or OpenStreetMap), plus places the group already uses. */
export function PlaceField({
  label,
  value,
  onChange,
  data,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  data: GroupData;
}) {
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const session = useRef(uid());

  useEffect(() => {
    if (!focused || query.trim().length < 3) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      const r = await searchPlaces(query, session.current, ctrl.signal);
      if (!ctrl.signal.aborted) {
        setResults(r);
        setLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, focused]);

  const recent = useMemo(() => recentPlaces(data, query), [data, query]);
  const online = query.trim().length >= 3 ? results : [];
  const list = [...recent, ...online.filter((o) => !recent.some((r) => r.value === o.value))].slice(0, 7);

  const pick = (s: PlaceSuggestion) => {
    onChange(s.value);
    setFocused(false);
    setQuery('');
    setResults([]);
    session.current = uid();
  };

  return (
    <View>
      <Label>{label}</Label>
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholder="Start typing a school, gym or address"
          placeholderTextColor="#8A93A0"
          value={value}
          onFocus={() => {
            setFocused(true);
            warmUpLocation();
          }}
          onBlur={() => setTimeout(() => setFocused(false), 200)}
          onChangeText={(v) => {
            onChange(v);
            setQuery(v);
          }}
          style={{
            fontFamily: fonts.regular,
            fontSize: 15,
            color: colors.text,
            borderWidth: 1.5,
            borderColor: focused ? colors.teal : colors.border,
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 11,
            paddingRight: 36,
            minHeight: 46,
            backgroundColor: '#fff',
          }}
        />
        {loading ? <ActivityIndicator style={{ position: 'absolute', right: 12, top: 14 }} color={colors.teal} size="small" /> : null}
      </View>
      {focused && list.length > 0 ? (
        <View style={{ marginTop: 6, borderWidth: 1.5, borderColor: colors.border, borderRadius: 12, backgroundColor: '#fff', overflow: 'hidden' }}>
          {list.map((s, i) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={s.value}
              onPress={() => pick(s)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                gap: 10,
                alignItems: 'center',
                paddingHorizontal: 12,
                paddingVertical: 10,
                minHeight: 48,
                backgroundColor: pressed ? colors.tealTint : '#fff',
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.chipBg,
              })}
            >
              <Ionicons name={s.source === 'recent' ? 'time-outline' : 'location-outline'} size={18} color={colors.muted} />
              <View style={{ flex: 1 }}>
                <T w="bold" size={15}>
                  {s.main}
                </T>
                {s.secondary ? (
                  <T size={13} color={colors.muted} numberOfLines={1}>
                    {s.secondary}
                  </T>
                ) : null}
              </View>
            </Pressable>
          ))}
          <T size={11} color={colors.muted} style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.bg }}>
            {usingGoogle ? 'Suggestions from Google Maps' : 'Suggestions © OpenStreetMap contributors'}
          </T>
        </View>
      ) : null}
    </View>
  );
}
