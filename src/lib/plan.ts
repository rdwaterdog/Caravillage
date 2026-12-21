import type { Group, Plan } from './types';

/**
 * Paid features switch. Off during the test period: every family gets everything free.
 * Turn on (EXPO_PUBLIC_PAYWALL=on in EAS env) only for the paid launch build.
 */
export const paywallOn = process.env.EXPO_PUBLIC_PAYWALL === 'on';

export function planOf(group: Group | null | undefined): Plan {
  return group?.plan ?? 'tester';
}

/** True when this group gets the paid features. Testers keep them free. */
export function hasPro(group: Group | null | undefined): boolean {
  if (!paywallOn) return true;
  const p = planOf(group);
  return p === 'tester' || p === 'pro';
}

export function planLabel(group: Group | null | undefined): { title: string; body: string } {
  switch (planOf(group)) {
    case 'pro':
      return { title: 'Caravillage Pro', body: 'All features are on for your whole group.' };
    case 'free':
      return { title: 'Free plan', body: paywallOn ? 'Some features need Caravillage Pro.' : 'All features are free right now.' };
    default:
      return { title: 'Test family: everything free', body: 'Thanks for testing Caravillage. Every feature is free for your group.' };
  }
}
