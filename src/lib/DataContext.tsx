import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { DemoBackend, LiveBackend, type Backend } from './backend';
import { getPushToken, showLocal } from './notifications';
import { useReminderSetting, useRideReminders } from './reminders';
import { isLive, supabase } from './supabase';
import type { Adult, AlertTrigger, GroupData, Kid } from './types';
import { forgetVoice, setUpVoice } from './voice';

interface Ctx {
  backend: Backend;
  loading: boolean;
  error: string | null;
  signedIn: boolean;
  data: GroupData | null;
  me: Adult | null;
  /** Set when a kid is signed in on this phone: view only, no adding or editing. */
  meKid: Kid | null;
  isKid: boolean;
  myFamilyId: string | null;
  refresh(): Promise<void>;
  /** Run a change, alert the right people, then reload. */
  act<T>(fn: (b: Backend) => Promise<T>, trigger?: AlertTrigger | ((r: T) => AlertTrigger | AlertTrigger[] | null)): Promise<T>;
  /** Minutes before each ride to remind this phone (0 = off). null while loading. */
  reminderMinutes: number | null;
  setReminderMinutes(m: number): Promise<void>;
  /** Demo only: switch who "I" am, to see the app as another parent. */
  setDemoMe?(adultId: string): Promise<void>;
  resetDemo?(): Promise<void>;
}

const DataContext = createContext<Ctx | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [backend] = useState<Backend>(() => (isLive ? new LiveBackend() : new DemoBackend()));
  const [data, setData] = useState<GroupData | null>(null);
  const [meId, setMeId] = useState<string | null>(null);
  const [meKidId, setMeKidId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(!isLive);
  const pushSaved = useRef(false);
  const [reminderMinutes, setReminderMinutes] = useReminderSetting();
  useRideReminders(data, meId, meKidId, reminderMinutes);

  const refresh = useCallback(async () => {
    try {
      const r = await backend.load();
      setData(r.data);
      setMeId(r.meId);
      setMeKidId(r.meKidId ?? null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    // refresh() awaits the backend before setting state, so this is not a synchronous cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    if (!supabase) return;
    supabase.auth.getSession().then(({ data: s }) => setSignedIn(!!s.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setSignedIn(!!session);
      // Not awaited: Supabase calls made inside this callback must not block it.
      if (event === 'SIGNED_OUT') setTimeout(() => forgetVoice().catch(() => {}), 0);
      refresh();
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  // Live mode: register this phone for push once we know who I am.
  useEffect(() => {
    if (backend.mode !== 'live' || (!meId && !meKidId) || pushSaved.current || !backend.savePushToken) return;
    pushSaved.current = true;
    const owner = meId ? { adultId: meId } : { kidId: meKidId! };
    getPushToken().then((t) => {
      if (t) backend.savePushToken!(owner, t).catch(() => {});
    });
  }, [backend, meId, meKidId]);

  // iPhone: let Siri send "On my way" and "I'm here" for this driver.
  useEffect(() => {
    if (backend.mode === 'live' && meId) setUpVoice(meId).catch((e) => console.warn('voice setup failed', e));
  }, [backend, meId]);

  // Rides can change while the app is in the background (Siri, other parents), so reload on return.
  useEffect(() => {
    if (backend.mode !== 'live') return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [backend, refresh]);

  const act = useCallback<Ctx['act']>(
    async (fn, trigger) => {
      if (meKidId) throw new Error('Kids can see rides but can’t change them. Ask a parent.');
      const result = await fn(backend);
      const t = typeof trigger === 'function' ? trigger(result) : trigger;
      const list = t ? (Array.isArray(t) ? t : [t]) : [];
      if (list.length && backend.mode === 'demo') await refresh(); // so alert text sees the new state
      for (const one of list) {
        const mine = await backend.notify(one, meId);
        if (mine) await showLocal(mine.title, mine.body);
      }
      await refresh();
      return result;
    },
    [backend, meId, meKidId, refresh],
  );

  const value = useMemo<Ctx>(() => {
    const me = data?.adults.find((a) => a.id === meId) ?? null;
    const meKid = data?.kids.find((k) => k.id === meKidId) ?? null;
    const base: Ctx = {
      backend,
      loading,
      error,
      signedIn,
      data,
      me,
      meKid,
      isKid: !!meKid,
      myFamilyId: me?.family_id ?? meKid?.family_id ?? null,
      refresh,
      act,
      reminderMinutes,
      setReminderMinutes,
    };
    if (backend instanceof DemoBackend) {
      base.setDemoMe = async (id: string) => {
        await backend.setMe(id);
        await refresh();
      };
      base.resetDemo = async () => {
        await backend.reset();
        await refresh();
      };
    }
    return base;
  }, [backend, loading, error, signedIn, data, meId, meKidId, refresh, act, reminderMinutes, setReminderMinutes]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const c = useContext(DataContext);
  if (!c) throw new Error('useData outside DataProvider');
  return c;
}
