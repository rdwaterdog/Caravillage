import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { createElement, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dateToTime, fromISODate, prettyDate, prettyTime, timeToDate, toISODate } from '@/lib/dates';
import { initials } from '@/lib/logic';
import { cardShadow, colors, fonts, kindStyle } from '@/lib/theme';
import type { RideKind } from '@/lib/types';

type Weight = 'regular' | 'semibold' | 'bold' | 'heavy';

export function T({
  w = 'regular',
  size = 15,
  color = colors.text,
  style,
  ...rest
}: TextProps & { w?: Weight; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  return <Text {...rest} style={[{ fontFamily: fonts[w], fontSize: size, color }, style]} />;
}

export function Screen({ children, scroll = true, pad = true }: { children: ReactNode; scroll?: boolean; pad?: boolean }) {
  const inner = <View style={[{ gap: 14 }, pad && { padding: 18, paddingBottom: 40 }]}>{children}</View>;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  style,
  icon,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode;
}) {
  const bg = { primary: colors.teal, secondary: '#fff', ghost: 'transparent', danger: '#fff' }[kind];
  const fg = { primary: '#fff', secondary: colors.teal, ghost: colors.teal, danger: colors.danger }[kind];
  const border = kind === 'secondary' ? colors.teal : kind === 'danger' ? colors.danger : 'transparent';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon}
      <T w="heavy" size={15} color={fg}>
        {label}
      </T>
    </Pressable>
  );
}

export function Chip({ label, on, onPress, color }: { label: string; on: boolean; onPress: () => void; color?: string }) {
  const c = color ?? colors.teal;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={[styles.chip, on && { backgroundColor: c, borderColor: c }]}
    >
      <T w="bold" size={14} color={on ? '#fff' : '#374151'}>
        {label}
      </T>
    </Pressable>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <View style={styles.segWrap}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.value === value }}
          onPress={() => onChange(o.value)}
          style={[styles.seg, o.value === value && styles.segOn]}
        >
          <T w="heavy" size={14} color={o.value === value ? colors.teal : colors.muted}>
            {o.label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

export function KindBadge({ kind }: { kind: RideKind }) {
  const k = kindStyle[kind];
  return (
    <View style={{ backgroundColor: k.bg, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <T w="heavy" size={11} color={k.fg} style={{ letterSpacing: 0.5, textTransform: 'uppercase' }}>
        {k.label}
      </T>
    </View>
  );
}

export function Avatar({ name, color = colors.teal, size = 40 }: { name: string; color?: string; size?: number }) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}
    >
      <T w="heavy" size={size * 0.38} color="#fff">
        {initials(name)}
      </T>
    </View>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <T w="heavy" size={13} color={colors.muted} style={{ marginBottom: 6 }}>
      {children}
    </T>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View>
      {label ? <Label>{label}</Label> : null}
      <TextInput
        placeholderTextColor="#8A93A0"
        {...props}
        accessibilityLabel={label ?? props.placeholder}
        style={[styles.input, props.multiline && { minHeight: 80, textAlignVertical: 'top' }, style]}
      />
    </View>
  );
}

function PickerButton({ text, placeholder, onPress }: { text: string; placeholder: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={[styles.input, { justifyContent: 'center' }]}>
      <T size={15} color={text ? colors.text : '#8A93A0'}>
        {text || placeholder}
      </T>
    </Pressable>
  );
}

/** In a web browser the native picker isn't available, so use the browser's own date/time input. */
function WebInput({ type, value, onChange }: { type: 'date' | 'time'; value: string; onChange: (v: string) => void }) {
  return createElement('input', {
    type,
    value,
    step: type === 'time' ? 300 : undefined,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
    style: {
      fontFamily: fonts.regular,
      fontSize: 15,
      color: colors.text,
      border: `1.5px solid ${colors.border}`,
      borderRadius: 12,
      padding: '11px 12px',
      minHeight: 46,
      width: '100%',
      boxSizing: 'border-box',
      backgroundColor: '#fff',
      outline: 'none',
    },
  });
}

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'web') {
    return (
      <View>
        <Label>{label}</Label>
        <WebInput type="date" value={value} onChange={(v) => v && onChange(v)} />
      </View>
    );
  }
  const onPick = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (e.type === 'set' && d) onChange(toISODate(d));
  };
  return (
    <View>
      <Label>{label}</Label>
      <PickerButton text={prettyDate(value)} placeholder="Pick a date" onPress={() => setOpen((o) => !o)} />
      {open && (
        <DateTimePicker value={fromISODate(value)} mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'} onChange={onPick} />
      )}
    </View>
  );
}

export function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1 }}>
        <Label>{label}</Label>
        <WebInput type="time" value={value ?? ''} onChange={(v) => onChange(v || null)} />
      </View>
    );
  }
  const onPick = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (e.type === 'set' && d) onChange(dateToTime(d));
  };
  return (
    <View style={{ flex: 1 }}>
      <Label>{label}</Label>
      <PickerButton text={prettyTime(value)} placeholder="Add time" onPress={() => setOpen((o) => !o)} />
      {open && (
        <DateTimePicker
          value={timeToDate(value)}
          mode="time"
          minuteInterval={5}
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onPick}
        />
      )}
      {value && Platform.OS === 'ios' && open ? <Button kind="ghost" label="Done" onPress={() => setOpen(false)} /> : null}
    </View>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
      <T w="heavy" size={16}>
        {title}
      </T>
      {body ? (
        <T size={14} color={colors.muted} style={{ textAlign: 'center', marginTop: 4 }}>
          {body}
        </T>
      ) : null}
    </Card>
  );
}

export function Toggle({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      hitSlop={8}
      style={[styles.tg, on && { backgroundColor: colors.teal }]}
    >
      <View style={[styles.tgKnob, on && { left: 24 }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, gap: 10, ...cardShadow },
  btn: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  chip: {
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 40,
    justifyContent: 'center',
  },
  segWrap: { flexDirection: 'row', backgroundColor: colors.chipBg, borderRadius: 12, padding: 4, gap: 4 },
  seg: { flex: 1, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: '#fff', ...cardShadow },
  input: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    minHeight: 46,
    backgroundColor: '#fff',
  },
  tg: { width: 52, height: 32, borderRadius: 999, backgroundColor: '#C9CED6' },
  tgKnob: { position: 'absolute', top: 4, left: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' },
});
