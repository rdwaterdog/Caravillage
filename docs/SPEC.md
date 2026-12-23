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

## Added 2026-12 (after comparing with Carpool-Kids)
Carpool-Kids reviewers' top complaints are one driver per event and no seat counts, and it charges for
driving reports and calendar sync. Caravillage now has, free:

### Seats and extra cars
- Each leg's main driver can set **open seats** (when creating the ride or on the ride).
- **Add a car: I'll drive too** adds an extra car on a leg (`ride_cars` table). Riders that don't fit
  move into the new car automatically; **Choose riders** moves kids between cars. Riders not in an
  extra car ride with the main driver.
- A yellow banner and the ride card say "needs N more seats" when riders outnumber seats. The
  "Need driver" filter on the Rides tab includes rides short of seats.
- With several cars, each driver marks their own car (On my way / Picked up / Dropped off), and only
  the parents of kids in that car are alerted.

### Fair share report (Calendar tab > Fair share)
- Counts **trips** (one car, one leg) driven per family and adult over 30 days, 90 days or the school
  year (from Aug 1).
- Each trip is shared between the families whose kids rode in that car, giving each family's
  **fair share**. Families are listed most-behind first with a nudge, plus the number of rides in
  the next two weeks that still need a driver.

### Calendar sync (Calendar tab > Sync to my calendar)
- Live: a private per-parent feed (`calendar` edge function, `calendar_feeds` table) for
  **My family** or **Whole group**, with buttons for Google Calendar and Apple Calendar and a link to
  share. Titles say "🚗 John drives" for your family's drives, "Mia: Practice pick up, Rosa drives"
  for your kids' rides. Times are local (floating) times. The link can be replaced if it leaks.
- Every ride leg has **Add to my calendar** (Google Calendar link).
- Demo mode on the web can download an .ics file.

### Hands-free updates (iPhone, CarPlay)
- Siri App Shortcuts for **On my way** and **I'm here** (`plugins/ios/RideVoice.swift`, compiled into the
  app by `plugins/withRideVoice.js`). They call `notify` with a per-phone voice key (`voice_keys` table)
  that can only send these two updates for its owner's rides.
- The server picks the ride: legs the driver drives, from 1 hour ago to 2 hours ahead, not picked up yet.
  "I'm here" goes to the ride they said "on my way" for. Otherwise the closest one wins if it's at least
  30 minutes closer than the next; if not, Siri asks. A repeat within 2 minutes isn't sent again.

## Not in v1 (next)
- v1.1: Text (SMS) alerts through Twilio for extra contacts and anyone who opts in. Needs a Twilio account (about $1/month per number + ~1¢ per text).
- v1.2: Import events from calendar feeds (iCal links from Skyward, team sites, Google Calendar) and share/paste an event into "New ride".
- Later: recurring rules beyond weekly copies, kid mode, "can't drive this week" and swap requests, live location, weather/cancel-all button.

## How it's built
- **App**: React Native with Expo (SDK 58), Expo Router, TypeScript. Teal look (#0F766E), Nunito font.
- **Backend**: Supabase (Postgres database, sign-in by emailed code, row-level security so a group only sees its own data).
- **Alerts**: a Supabase Edge Function (`notify`) works out who should hear about an event and sends Expo push messages (and later Twilio texts).
- **Demo mode**: with no Supabase keys set, the app runs on the phone alone with made-up families, so it can be tried right away in Expo Go.

## Data model (Supabase)
`groups`, `families`, `adults` (linked to a sign-in via `user_id`), `kids` (a kid's own view-only phone sign-in via `user_id`), `rides`, `ride_passengers`, `ride_events` (on the way / I'm here / picked up / dropped off), `follows`, `extra_contacts`, `push_tokens` and `alerts` (each for a parent or a kid), `kid_login_codes`. See `supabase/migrations/`.
