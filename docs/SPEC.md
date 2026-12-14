# Caravillage: first version (v1) spec

Caravillage is a carpool app for a group of families. It runs on iPhone and Android from one codebase.

## Who uses it

- **Parents and other adults** in a carpool group. Any adult can create a ride, offer to drive, and mark kids picked up or dropped off.
- **Extra contacts** (grandparents, sitters) who get alerts but don't use the app. Text alerts for them come in v1.1.

## What v1 does

### Groups and families
- A **group** is one carpool crew (for example "Lincoln Carpool Crew"). People join with a 6-letter invite code.
- Each group has **families**. Each family has **adults** (who can drive) and **kids** (who ride).
- Anyone in the group can add a family, adult, or kid. (Tighten later if needed.)

### Rides
A ride is one outing with two legs:

| Field | Notes |
| --- | --- |
| Title | "School run", "Volleyball practice", "Sleepover at the Garcias" |
| Kind | School, Sports, Sleepover, Other (colour badge) |
| Date | One day. "Repeat weekly for N weeks" creates copies for regular school runs. |
| Drop off | time, location, driver (optional: shows "Needs a driver") |
| Pick up | time, location, driver (can be a different adult) |
| Passengers | kids from any family in the group |
| Notes for drivers | gate codes, car seats, who sits where |
| Notes for passengers | bring gear, snack, overnight bag |

- On a ride, any adult can tap **I'll drive** on a leg that needs a driver.
- The driver taps **Picked up** and **Dropped off** for each leg. Parents are alerted.

### Calendars
- **My family**: rides where one of my kids rides or someone in my family drives.
- **Whole group**: every ride in the group.
- Week view with day strip, swipe/tap to change week; tap a ride to open it.

### Alerts
- Parents are alerted automatically for their own kids: new ride, ride changed, driver assigned, picked up, dropped off.
- **Follow** other kids or drivers to get their alerts too.
- **Extra contacts** per family (name + phone/email). Stored in v1; texts start in v1.1.
- An in-app **Alerts** feed lists recent alerts.
- Push notifications go through Expo's free push service.

## Not in v1 (next)
- v1.1: Text (SMS) alerts through Twilio for extra contacts and anyone who opts in. Needs a Twilio account (about $1/month per number + ~1¢ per text).
- v1.2: Import events from calendar feeds (iCal links from Skyward, team sites, Google Calendar) and share/paste an event into "New ride".
- Later: recurring rules beyond weekly copies, swap requests, maps/directions, live location.

## How it's built
- **App**: React Native with Expo (SDK 58), Expo Router, TypeScript. Teal look (#0F766E), Nunito font.
- **Backend**: Supabase (Postgres database, sign-in by emailed code, row-level security so a group only sees its own data).
- **Alerts**: a Supabase Edge Function (`notify`) works out who should hear about an event and sends Expo push messages (and later Twilio texts).
- **Demo mode**: with no Supabase keys set, the app runs on the phone alone with made-up families, so it can be tried right away in Expo Go.

## Data model (Supabase)
`groups`, `families`, `adults` (linked to a sign-in via `user_id`), `kids`, `rides`, `ride_passengers`, `ride_events` (picked up / dropped off), `follows`, `extra_contacts`, `push_tokens`, `alerts`. See `supabase/migrations/`.
