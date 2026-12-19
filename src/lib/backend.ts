import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDays, uid } from './dates';
import { makeDemoData } from './demoData';
import { alertText, kidAlertText, recipientsFor } from './logic';
import { supabase } from './supabase';
import type {
  Adult,
  AlertTrigger,
  ExtraContact,
  Family,
  GroupData,
  Kid,
  Leg,
  Ride,
  RideCar,
  RideDraft,
  RideEventKind,
} from './types';

export interface LoadResult {
  data: GroupData | null;
  /** The signed-in parent, or null. */
  meId: string | null;
  /** The signed-in kid (view only), or null. */
  meKidId?: string | null;
}

/** Who owns an alert list or a push token: a parent or a kid. */
export type Owner = { adultId: string } | { kidId: string };

export interface Backend {
  mode: 'demo' | 'live';
  load(): Promise<LoadResult>;
  /** Creates (or updates when id is given). repeatWeeks > 1 makes weekly copies. Returns the ride ids. */
  saveRide(draft: RideDraft, meId: string | null, id?: string, repeatWeeks?: number): Promise<string[]>;
  deleteRide(id: string): Promise<void>;
  setDriver(rideId: string, leg: Leg, adultId: string | null): Promise<void>;
  addEvent(rideId: string, leg: Leg, kind: RideEventKind, byAdultId: string | null, etaMinutes?: number | null): Promise<void>;
  /** Open seats in the main driver's car on a leg. */
  setSeats(rideId: string, leg: Leg, seats: number | null): Promise<void>;
  addCar(rideId: string, leg: Leg, driverId: string | null, seats: number): Promise<RideCar>;
  updateCar(id: string, patch: Partial<Pick<RideCar, 'driver_id' | 'seats' | 'kid_ids'>>): Promise<void>;
  removeCar(id: string): Promise<void>;
  /** Live only: this parent's private calendar feed token. */
  calendarToken?(): Promise<string | null>;
  resetCalendarToken?(): Promise<string | null>;
  addFamily(name: string, color: string): Promise<Family>;
  addAdult(familyId: string, name: string, phone: string | null): Promise<Adult>;
  addKid(familyId: string, name: string): Promise<Kid>;
  removePerson(type: 'adult' | 'kid', id: string): Promise<void>;
  setFollow(adultId: string, targetType: 'kid' | 'adult', targetId: string, on: boolean): Promise<void>;
  addContact(c: Omit<ExtraContact, 'id'>): Promise<void>;
  removeContact(id: string): Promise<void>;
  clearAlerts(owner: Owner): Promise<void>;
  /** Parent: a one-time code to set up one of their kids' phones. Demo: turns the kid's phone on. */
  makeKidLoginCode(kidId: string): Promise<string>;
  /** Parent: stop a kid's phone getting rides and alerts. */
  unlinkKidPhone(kidId: string): Promise<void>;
  /** Records alerts for everyone who should hear about this, and sends push (live) . Returns alert for me if any. */
  notify(trigger: AlertTrigger, meId: string | null): Promise<{ title: string; body: string } | null>;
  savePushToken?(owner: Owner, token: string): Promise<void>;
  /** Deletes the signed-in person's account and data (required by Apple and Google). Demo: resets the demo. */
  deleteAccount(): Promise<void>;
}

// ---------------------------------------------------------------- demo (on-device only)

const DEMO_KEY = 'caravillage.demo.v3';

export class DemoBackend implements Backend {
  mode = 'demo' as const;
  private data!: GroupData;
  private meId = 'a1';

  private async persist() {
    await AsyncStorage.setItem(DEMO_KEY, JSON.stringify({ data: this.data, meId: this.meId }));
  }

  async load(): Promise<LoadResult> {
    if (!this.data) {
      const raw = await AsyncStorage.getItem(DEMO_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.data = parsed.data;
        this.data.cars ??= []; // saved before cars existed
        this.meId = parsed.meId;
      } else {
        const d = makeDemoData();
        this.data = d.data;
        this.meId = d.meId;
        await this.persist();
      }
    }
    const isKid = this.data.kids.some((k) => k.id === this.meId);
    return { data: structuredCloneSafe(this.data), meId: isKid ? null : this.meId, meKidId: isKid ? this.meId : null };
  }

  async setMe(id: string) {
    this.meId = id;
    await this.persist();
  }

  async reset() {
    await AsyncStorage.removeItem(DEMO_KEY);
    // @ts-expect-error force reload
    this.data = undefined;
  }

  async saveRide(draft: RideDraft, meId: string | null, id?: string, repeatWeeks = 1) {
    if (id) {
      const i = this.data.rides.findIndex((r) => r.id === id);
      if (i >= 0) this.data.rides[i] = { ...this.data.rides[i], ...draft };
      await this.persist();
      return [id];
    }
    const ids: string[] = [];
    for (let w = 0; w < Math.max(1, repeatWeeks); w++) {
      const r: Ride = { ...draft, id: uid(), group_id: this.data.group.id, created_by: meId, date: addDays(draft.date, 7 * w) };
      this.data.rides.push(r);
      ids.push(r.id);
    }
    await this.persist();
    return ids;
  }

  async deleteRide(id: string) {
    this.data.rides = this.data.rides.filter((r) => r.id !== id);
    this.data.events = this.data.events.filter((e) => e.ride_id !== id);
    this.data.cars = this.data.cars.filter((c) => c.ride_id !== id);
    await this.persist();
  }

  async setDriver(rideId: string, leg: Leg, adultId: string | null) {
    const r = this.data.rides.find((x) => x.id === rideId);
    if (r) r[leg === 'dropoff' ? 'dropoff_driver_id' : 'pickup_driver_id'] = adultId;
    await this.persist();
  }

  async addEvent(rideId: string, leg: Leg, kind: RideEventKind, byAdultId: string | null, etaMinutes: number | null = null) {
    this.data.events.push({ id: uid(), ride_id: rideId, leg, kind, by_adult_id: byAdultId, eta_minutes: etaMinutes, at: new Date().toISOString() });
    await this.persist();
  }

  async setSeats(rideId: string, leg: Leg, seats: number | null) {
    const r = this.data.rides.find((x) => x.id === rideId);
    if (r) r[leg === 'dropoff' ? 'dropoff_seats' : 'pickup_seats'] = seats;
    await this.persist();
  }

  async addCar(rideId: string, leg: Leg, driverId: string | null, seats: number) {
    const c: RideCar = { id: uid(), ride_id: rideId, leg, driver_id: driverId, seats, kid_ids: [] };
    this.data.cars.push(c);
    await this.persist();
    return c;
  }

  async updateCar(id: string, patch: Partial<Pick<RideCar, 'driver_id' | 'seats' | 'kid_ids'>>) {
    const c = this.data.cars.find((x) => x.id === id);
    if (c) Object.assign(c, patch);
    await this.persist();
  }

  async removeCar(id: string) {
    this.data.cars = this.data.cars.filter((c) => c.id !== id);
    await this.persist();
  }

  async addFamily(name: string, color: string) {
    const f: Family = { id: uid(), group_id: this.data.group.id, name, color };
    this.data.families.push(f);
    await this.persist();
    return f;
  }

  async addAdult(familyId: string, name: string, phone: string | null) {
    const a: Adult = { id: uid(), family_id: familyId, name, phone, user_id: null };
    this.data.adults.push(a);
    await this.persist();
    return a;
  }

  async addKid(familyId: string, name: string) {
    const k: Kid = { id: uid(), family_id: familyId, name };
    this.data.kids.push(k);
    await this.persist();
    return k;
  }

  async removePerson(type: 'adult' | 'kid', id: string) {
    if (type === 'adult') {
      this.data.adults = this.data.adults.filter((a) => a.id !== id);
      this.data.rides.forEach((r) => {
        if (r.dropoff_driver_id === id) r.dropoff_driver_id = null;
        if (r.pickup_driver_id === id) r.pickup_driver_id = null;
      });
      this.data.cars.forEach((c) => {
        if (c.driver_id === id) c.driver_id = null;
      });
    } else {
      this.data.kids = this.data.kids.filter((k) => k.id !== id);
      this.data.rides.forEach((r) => (r.passenger_ids = r.passenger_ids.filter((p) => p !== id)));
      this.data.cars.forEach((c) => (c.kid_ids = c.kid_ids.filter((k) => k !== id)));
    }
    this.data.follows = this.data.follows.filter((f) => f.target_id !== id && f.adult_id !== id);
    await this.persist();
  }

  async setFollow(adultId: string, targetType: 'kid' | 'adult', targetId: string, on: boolean) {
    this.data.follows = this.data.follows.filter(
      (f) => !(f.adult_id === adultId && f.target_type === targetType && f.target_id === targetId),
    );
    if (on) this.data.follows.push({ id: uid(), adult_id: adultId, target_type: targetType, target_id: targetId });
    await this.persist();
  }

  async addContact(c: Omit<ExtraContact, 'id'>) {
    this.data.contacts.push({ ...c, id: uid() });
    await this.persist();
  }

  async removeContact(id: string) {
    this.data.contacts = this.data.contacts.filter((c) => c.id !== id);
    await this.persist();
  }

  async clearAlerts(owner: Owner) {
    this.data.alerts = this.data.alerts.filter((a) =>
      'adultId' in owner ? a.adult_id !== owner.adultId : a.kid_id !== owner.kidId,
    );
    await this.persist();
  }

  async makeKidLoginCode(kidId: string) {
    const k = this.data.kids.find((x) => x.id === kidId);
    if (k) k.user_id = `demo-${kidId}`;
    await this.persist();
    return 'DEMO' + kidId.toUpperCase().slice(-2);
  }

  async unlinkKidPhone(kidId: string) {
    const k = this.data.kids.find((x) => x.id === kidId);
    if (k) k.user_id = null;
    this.data.alerts = this.data.alerts.filter((a) => a.kid_id !== kidId);
    if (this.meId === kidId) this.meId = this.data.adults.find((a) => a.family_id === k?.family_id)?.id ?? 'a1';
    await this.persist();
  }

  async notify(trigger: AlertTrigger, meId: string | null) {
    const ride = this.data.rides.find((r) => r.id === trigger.rideId);
    if (!ride) return null;
    const { adultIds, kidIds } = recipientsFor(this.data, ride, trigger);
    const msg = alertText(this.data, ride, trigger);
    const at = new Date().toISOString();
    adultIds.forEach((adult_id) => this.data.alerts.push({ id: uid(), adult_id, ride_id: ride.id, at, ...msg }));
    const kidMsg = kidAlertText(this.data, ride, trigger);
    kidIds.forEach((kid_id) => this.data.alerts.push({ id: uid(), adult_id: null, kid_id, ride_id: ride.id, at, ...kidMsg }));
    await this.persist();
    return meId && adultIds.includes(meId) ? msg : null;
  }

  async deleteAccount() {
    await this.reset();
  }
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

// ---------------------------------------------------------------- live (Supabase)

function must<T = any>(res: { data: unknown; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

export class LiveBackend implements Backend {
  mode = 'live' as const;
  private sb = supabase!;

  async load(): Promise<LoadResult> {
    const { data: session } = await this.sb.auth.getSession();
    if (!session.session) return { data: null, meId: null };
    const uidNow = session.session.user.id;
    const meRes = await this.sb.from('adults').select('*').eq('user_id', uidNow).maybeSingle();
    if (meRes.error) throw new Error(meRes.error.message);
    const me = meRes.data as Adult | null;
    let meKid: Kid | null = null;
    if (!me) {
      const kidRes = await this.sb.from('kids').select('*').eq('user_id', uidNow).maybeSingle();
      if (kidRes.error) throw new Error(kidRes.error.message);
      meKid = kidRes.data as Kid | null;
      if (!meKid) return { data: null, meId: null };
    }

    // Kids can only read: the database only shows them their own rides and alerts.
    const groupId = must(await this.sb.rpc(me ? 'my_group_id' : 'kid_group_id')) as string;
    const [group, families, adults, kids, rides, passengers, events, cars, follows, contacts, alerts] = await Promise.all([
      this.sb.from('groups').select('*').eq('id', groupId).single(),
      this.sb.from('families').select('*').order('name'),
      this.sb.from('adults').select('*').order('name'),
      this.sb.from('kids').select('*').order('name'),
      // A year back, so the fair share report can cover a school year.
      this.sb.from('rides').select('*').gte('date', addDays(new Date().toISOString().slice(0, 10), -365)).order('date'),
      this.sb.from('ride_passengers').select('*'),
      this.sb.from('ride_events').select('*'),
      this.sb.from('ride_cars').select('*').order('created_at'),
      this.sb.from('follows').select('*'),
      this.sb.from('extra_contacts').select('*'),
      this.sb.from('alerts').select('*').order('at', { ascending: false }).limit(100),
    ]);
    const pRows = must(passengers) as { ride_id: string; kid_id: string }[];
    const data: GroupData = {
      group: must(group),
      families: must(families),
      adults: must(adults),
      kids: must(kids),
      rides: (must(rides) as Omit<Ride, 'passenger_ids'>[]).map((r) => ({
        ...r,
        passenger_ids: pRows.filter((p) => p.ride_id === r.id).map((p) => p.kid_id),
      })),
      events: must(events),
      cars: must(cars),
      follows: must(follows),
      contacts: must(contacts),
      alerts: must(alerts),
    };
    return { data, meId: me?.id ?? null, meKidId: meKid?.id ?? null };
  }

  private async setPassengers(rideId: string, kidIds: string[]) {
    must(await this.sb.from('ride_passengers').delete().eq('ride_id', rideId));
    if (kidIds.length) {
      must(await this.sb.from('ride_passengers').insert(kidIds.map((kid_id) => ({ ride_id: rideId, kid_id }))));
    }
  }

  async saveRide(draft: RideDraft, meId: string | null, id?: string, repeatWeeks = 1) {
    const { passenger_ids, ...row } = draft;
    if (id) {
      must(await this.sb.from('rides').update(row).eq('id', id));
      await this.setPassengers(id, passenger_ids);
      return [id];
    }
    const groupId = must(await this.sb.rpc('my_group_id')) as string;
    const rows = Array.from({ length: Math.max(1, repeatWeeks) }, (_, w) => ({
      ...row,
      group_id: groupId,
      created_by: meId,
      date: addDays(draft.date, 7 * w),
    }));
    const created = must(await this.sb.from('rides').insert(rows).select('id')) as { id: string }[];
    for (const r of created) await this.setPassengers(r.id, passenger_ids);
    return created.map((r) => r.id);
  }

  async deleteRide(id: string) {
    must(await this.sb.from('rides').delete().eq('id', id));
  }

  async setDriver(rideId: string, leg: Leg, adultId: string | null) {
    const col = leg === 'dropoff' ? 'dropoff_driver_id' : 'pickup_driver_id';
    must(await this.sb.from('rides').update({ [col]: adultId }).eq('id', rideId));
  }

  async addEvent(rideId: string, leg: Leg, kind: RideEventKind, byAdultId: string | null, etaMinutes: number | null = null) {
    must(await this.sb.from('ride_events').insert({ ride_id: rideId, leg, kind, by_adult_id: byAdultId, eta_minutes: etaMinutes }));
  }

  async setSeats(rideId: string, leg: Leg, seats: number | null) {
    const col = leg === 'dropoff' ? 'dropoff_seats' : 'pickup_seats';
    must(await this.sb.from('rides').update({ [col]: seats }).eq('id', rideId));
  }

  async addCar(rideId: string, leg: Leg, driverId: string | null, seats: number) {
    return must(
      await this.sb.from('ride_cars').insert({ ride_id: rideId, leg, driver_id: driverId, seats, kid_ids: [] }).select().single(),
    ) as RideCar;
  }

  async updateCar(id: string, patch: Partial<Pick<RideCar, 'driver_id' | 'seats' | 'kid_ids'>>) {
    must(await this.sb.from('ride_cars').update(patch).eq('id', id));
  }

  async removeCar(id: string) {
    must(await this.sb.from('ride_cars').delete().eq('id', id));
  }

  async calendarToken() {
    return must(await this.sb.rpc('my_calendar_token')) as string | null;
  }

  async resetCalendarToken() {
    return must(await this.sb.rpc('reset_my_calendar_token')) as string | null;
  }

  async addFamily(name: string, color: string) {
    const groupId = must(await this.sb.rpc('my_group_id')) as string;
    return must(await this.sb.from('families').insert({ group_id: groupId, name, color }).select().single()) as Family;
  }

  async addAdult(familyId: string, name: string, phone: string | null) {
    return must(await this.sb.from('adults').insert({ family_id: familyId, name, phone }).select().single()) as Adult;
  }

  async addKid(familyId: string, name: string) {
    return must(await this.sb.from('kids').insert({ family_id: familyId, name }).select().single()) as Kid;
  }

  async removePerson(type: 'adult' | 'kid', id: string) {
    must(await this.sb.from(type === 'adult' ? 'adults' : 'kids').delete().eq('id', id));
    must(await this.sb.from('follows').delete().eq('target_id', id));
  }

  async setFollow(adultId: string, targetType: 'kid' | 'adult', targetId: string, on: boolean) {
    if (on) {
      must(
        await this.sb
          .from('follows')
          .upsert({ adult_id: adultId, target_type: targetType, target_id: targetId }, { onConflict: 'adult_id,target_type,target_id' }),
      );
    } else {
      must(
        await this.sb.from('follows').delete().match({ adult_id: adultId, target_type: targetType, target_id: targetId }),
      );
    }
  }

  async addContact(c: Omit<ExtraContact, 'id'>) {
    must(await this.sb.from('extra_contacts').insert(c));
  }

  async removeContact(id: string) {
    must(await this.sb.from('extra_contacts').delete().eq('id', id));
  }

  async clearAlerts(owner: Owner) {
    if ('adultId' in owner) must(await this.sb.from('alerts').delete().eq('adult_id', owner.adultId));
    else must(await this.sb.from('alerts').delete().eq('kid_id', owner.kidId));
  }

  async makeKidLoginCode(kidId: string) {
    return must(await this.sb.rpc('make_kid_login_code', { kid: kidId })) as string;
  }

  async unlinkKidPhone(kidId: string) {
    must(await this.sb.rpc('unlink_kid_phone', { kid: kidId }));
  }

  async notify(trigger: AlertTrigger) {
    // The server works out who to tell, saves the alerts and sends push messages.
    const { error } = await this.sb.functions.invoke('notify', { body: trigger });
    if (error) console.warn('notify failed', error.message);
    return null; // the push itself shows on this phone if I'm a recipient
  }

  async savePushToken(owner: Owner, token: string) {
    const who = 'adultId' in owner ? { adult_id: owner.adultId, kid_id: null } : { adult_id: null, kid_id: owner.kidId };
    must(await this.sb.from('push_tokens').upsert({ token, ...who, updated_at: new Date().toISOString() }));
  }

  async deleteAccount() {
    must(await this.sb.rpc('delete_my_account'));
    // The sign-in no longer exists on the server; clear it from this phone too.
    await this.sb.auth.signOut({ scope: 'local' });
  }
}
