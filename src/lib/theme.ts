import type { RideKind } from './types';

export const colors = {
  teal: '#0F766E',
  tealDark: '#115E59',
  tealTint: '#F0FDFA',
  orange: '#9A3412',
  orangeTint: '#FFF7ED',
  bg: '#F6F7F9',
  card: '#FFFFFF',
  text: '#1F2937',
  textStrong: '#111827',
  muted: '#5B6472',
  border: '#D6DAE0',
  chipBg: '#EEF0F3',
  warn: '#B45309',
  danger: '#B91C1C',
};

export const fonts = {
  regular: 'Nunito_400Regular',
  semibold: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  heavy: 'Nunito_800ExtraBold',
};

export const kindStyle: Record<RideKind, { label: string; bg: string; fg: string }> = {
  school: { label: 'School', bg: '#E0F2FE', fg: '#075985' },
  sports: { label: 'Sports', bg: '#FFEDD5', fg: '#9A3412' },
  sleepover: { label: 'Sleepover', bg: '#EDE9FE', fg: '#5B21B6' },
  other: { label: 'Other', bg: '#F1F5F9', fg: '#334155' },
};

export const familyColors = ['#0F766E', '#2563EB', '#C2410C', '#7C3AED', '#BE185D', '#4D7C0F', '#0E7490', '#A16207'];

export const cardShadow = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.08,
  shadowRadius: 4,
  shadowOffset: { width: 0, height: 1 },
  elevation: 2,
};
