export type RideKind = 'school' | 'sports' | 'sleepover' | 'other';
export type Leg = 'dropoff' | 'pickup';
export type RideEventKind = 'on_the_way' | 'arrived' | 'picked_up' | 'dropped_off';

export interface Group {
  id: string;
  name: string;
  invite_code: string;
  /** 'tester' = test period, everything free. Missing on old demo data = tester. */
  plan?: Plan;
}

export type Plan = 'tester' | 'free' | 'pro';

export interface Family {
  id: string;
  group_id: string;
  name: string;
  color: string;
}

export interface Adult {
  id: string;
  family_id: string;
  name: string;
  phone: string | null;
  user_id: string | null;
}

export interface Kid {
  id: string;
  family_id: string;
  name: string;
  /** Set when the kid has their own phone set up (view only). */
  user_id?: string | null;
}

export interface Ride {
  id: string;
  group_id: string;
  title: string;
  kind: RideKind;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM (24h) or null when there is no drop off leg */
  dropoff_time: string | null;
  dropoff_location: string;
  dropoff_driver_id: string | null;
  pickup_time: string | null;
  pickup_location: string;
  pickup_driver_id: string | null;
  /** Open seats in the main driver's car for each leg (null = not said). */
  dropoff_seats?: number | null;
  pickup_seats?: number | null;
  notes_drivers: string;
  notes_passengers: string;
  passenger_ids: string[];
  created_by: string | null;
}

export interface RideEvent {
  id: string;
  ride_id: string;
  leg: Leg;
  kind: RideEventKind;
  by_adult_id: string | null;
  /** For 'on_the_way': minutes until the driver arrives. */
  eta_minutes?: number | null;
  at: string;
}

/**
 * An extra car on one leg of a ride, for when one car isn't enough (big teams).
 * Riders not put in an extra car ride with the leg's main driver.
 */
export interface RideCar {
  id: string;
  ride_id: string;
  leg: Leg;
  driver_id: string | null;
  seats: number;
  kid_ids: string[];
}

export interface Follow {
  id: string;
  adult_id: string;
  target_type: 'kid' | 'adult';
  target_id: string;
}

export interface ExtraContact {
  id: string;
  family_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  wants_texts: boolean;
}

export interface Alert {
  id: string;
  /** Who the alert is for: a parent or a kid with their own phone. */
  adult_id: string | null;
  kid_id?: string | null;
  ride_id: string | null;
  title: string;
  body: string;
  at: string;
}

export interface GroupData {
  group: Group;
  families: Family[];
  adults: Adult[];
  kids: Kid[];
  rides: Ride[];
  events: RideEvent[];
  cars: RideCar[];
  follows: Follow[];
  contacts: ExtraContact[];
  alerts: Alert[];
}

export type RideDraft = Omit<Ride, 'id' | 'group_id' | 'created_by'>;

export type AlertTrigger =
  | { type: 'ride_created'; rideId: string }
  | { type: 'ride_updated'; rideId: string }
  | { type: 'driver_assigned'; rideId: string; leg: Leg; adultId?: string | null }
  | { type: 'status'; rideId: string; leg: Leg; kind: RideEventKind; etaMinutes?: number | null; byAdultId?: string | null };
