# Caravillage

A carpool app for families who share the driving. One app for iPhone and Android.

- Rides with a **drop off** and a **pick up**, each with its own time, place and driver
- **Seats and extra cars**: each driver says how many seats they have; big teams add more cars and
  the app shows who rides in which car, and warns when there aren't enough seats
- **Fair share** report: who has driven, compared with each family's share
- **Calendar sync** to Google Calendar, Apple Calendar or Outlook
- Pick riders from any family, add notes for drivers and for riders
- **My family** and **Whole group** calendars
- Alerts for parents when their kids are picked up or dropped off, plus follows for other kids and drivers
- Demo mode with made-up families, so you can try it before anything is set up

See [docs/SPEC.md](docs/SPEC.md) for what v1 includes and what comes next.

---

## Try it on your phone (about 10 minutes, no accounts needed)

You need a computer (Mac or Windows) and your phone on the same Wi-Fi.

1. **Install Node.js** on the computer: go to https://nodejs.org and install the "LTS" version.
2. **Install Expo Go** on your phone from the App Store or Google Play.
3. **Download this code.** On the GitHub page click the green **Code** button, then **Download ZIP**, and unzip it.
   (Or, if you have GitHub Desktop: File > Clone repository > `rdwaterdog/caravillage`.)
4. **Open a terminal in the folder.**
   - Mac: open Terminal, type `cd ` (with a space), drag the unzipped folder into the window, press Enter.
   - Windows: open the folder, click the address bar, type `cmd`, press Enter.
5. Run these two commands (the first takes a few minutes the first time):
   ```
   npm install
   npx expo start
   ```
6. A QR code appears. **iPhone:** open the Camera app and point it at the code. **Android:** open Expo Go and tap "Scan QR code".

**If the phone says "Something went wrong" or "Failed to download remote update":** the phone can't reach the computer.
- On the phone, give Expo Go permission to use the local network (Android: Settings > Apps > Expo Go > Permissions > Nearby devices / Local network; iPhone: Settings > Expo Go > Local Network).
- Make sure the phone and computer are on the same Wi-Fi (not mobile data or a guest network).
- On Windows, set the Wi-Fi network to **Private** and allow **Node.js** through Windows Firewall.
- Or skip all that with `npx expo start --tunnel`.

You can also press **w** in the terminal to open the app in your computer's web browser.

The app opens in **demo mode** with three made-up families. Everything you change stays on your phone.
On the Families tab you can "see the app as" another parent to check how alerts look for them.

### Place suggestions when typing "Where"

When you type in a **Where** box, the app suggests places: first ones your group has used before, then
places near you. It works right away using free OpenStreetMap data. For Google Maps suggestions
(usually better for schools and businesses), add a Google key:

1. Go to https://console.cloud.google.com and sign in with a Google account.
2. Create a project (top bar > **New project**), name it `caravillage`.
3. Open **Billing** and add a card. Google requires one, but a carpool group's typing stays well inside the free monthly allowance.
4. Open **APIs & Services > Library**, search **Places API (New)**, click **Enable**.
5. Open **APIs & Services > Credentials > Create credentials > API key**. Copy the key.
   Click the key, and under **API restrictions** choose **Restrict key > Places API (New)**. Save.
6. In the app folder, copy `.env.example` to `.env` (if you haven't already) and paste the key after
   `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=`. Restart with `npx expo start`.

---

## Connect real families (Supabase, free tier)

This lets every family see the same rides. Do it once.

1. Go to https://supabase.com, sign up, and click **New project**. Name it `caravillage`, pick a strong database password (save it somewhere), choose the region closest to you.
2. When it's ready, open **SQL Editor** (left side), click **New query**, paste everything from
   [`supabase/migrations/20261214000000_init.sql`](supabase/migrations/20261214000000_init.sql), and click **Run**. You should see "Success".
   Then do the same for each other file in [`supabase/migrations`](supabase/migrations), in name order.
3. Open **Authentication > Sign In / Providers > Email** and make sure Email is on.
   Then open **Authentication > Email Templates > Magic Link** and add this line to the email:
   `Your Caravillage code is {{ .Token }}` (that's the 6-digit code people type into the app). Save.
   On the same page, turn on **Allow anonymous sign-ins**. Kids' phones use it: kids sign in with a code
   from a parent instead of an email.
4. Open **Project Settings > API**. Copy the **Project URL** and the **anon public** key.
5. In the app folder, copy `.env.example` to a new file named `.env` and paste the two values after the `=` signs.
6. Stop the app (Ctrl+C in the terminal) and run `npx expo start` again.

The app now asks for an email, sends a code, and lets you **start a carpool** or **join one with an invite code**.
Share the invite code from the Families tab with the other parents.

### Push notifications

Pick up and drop off alerts are sent by a small server function.

1. Install the Supabase command line tool: https://supabase.com/docs/guides/cli
2. In the app folder run:
   ```
   npx supabase login
   npx supabase link --project-ref YOUR-PROJECT-REF
   npx supabase functions deploy notify
   ```
   (The project ref is the part of your Project URL before `.supabase.co`.)
3. Push to phones needs a real app build (not Expo Go). See **Real app build** below.

### Real app build (Android)

A real build is the app installed on its own, with pop-up alerts. It is also what goes to the
Play Store later.

1. Firebase (free, carries Android pop-up alerts): at https://console.firebase.google.com create a
   project, add an Android app with package name `com.caravillage.app`, and download
   `google-services.json` into this folder (it is already in the repo).
2. In Firebase: gear icon > Project settings > Service accounts > **Generate new private key**.
   Upload that file at https://expo.dev > caravillage > Credentials > Android >
   com.caravillage.app > FCM V1 service account key. Never put this key file in the repo.
3. Build: `npx eas-cli@latest build --profile preview --platform android`. When it finishes,
   open the link on the Android phone and install the app.

The Supabase address and key come from EAS environment variables (environment "preview" and
"production"), the same values as in `.env`.

iPhone builds need an Apple Developer account ($99/year).

### Calendar sync (rides in Google or Apple Calendar)

Each parent gets a private calendar link (Calendar tab > **Sync to my calendar**). Calendar apps
check it on their own, so new and changed rides show up without doing anything. It needs one more
server function, deployed without sign-in checks because calendar apps can't sign in
(the private link itself is the key):
```
npx supabase functions deploy calendar --no-verify-jwt
```
In demo mode you can still try it: open the app in a web browser (press **w**) and use
**Download calendar file (.ics)**, or tap **Add to my calendar** on any ride.

### Kids' phones (view only)

Kids with a phone can see their own rides and get alerts, but can't add or change anything.

1. A parent opens **Families**, taps **Set up phone** next to their kid, and sends the 6-letter code
   (it works once, for 24 hours).
2. On the kid's phone: open Caravillage, tap **I'm a kid**, and type the code.

The kid sees only rides they're on, and gets alerts when their driver taps **On my way** or
**I'm here**, when a driver is picked, and when a ride changes, plus a reminder before each ride.
Tap **Has phone** next to the kid to make a code for a new phone or to turn it off.
This needs the kid accounts migration file and anonymous sign-ins (step 3 above), and
`npx supabase functions deploy notify` again so kids get push alerts.
In demo mode, Mia already has a phone: in **Families**, tap **Mia** under "Demo: see the app as".

### Hands-free ride updates (iPhone and CarPlay)

A driver can say **"Hey Siri, Caravillage on my way"** or **"Hey Siri, Caravillage I'm here"** on the
iPhone or through CarPlay. The app doesn't open and the phone can stay locked. Siri says which ride it
sent the update for, and asks when it isn't clear. Apple requires the app's name in the phrase. For a
shorter one, make a shortcut with the Caravillage action in Apple's Shortcuts app and name it what you
want to say.

This needs three things:

1. Run `supabase/migrations/20261223000000_voice_keys.sql` in the Supabase SQL editor.
2. Deploy the alerts function again: `npx supabase functions deploy notify --no-verify-jwt`
   (Siri has a voice key instead of a sign-in; the function checks both itself).
3. Make a new iPhone build. Then open the app once and sign in, so the phone gets its key.

There is no Android version: Google stopped accepting new apps for voice commands (App Actions).

### Text messages (coming in v1.1)

The `notify` function can already send texts to extra contacts (like grandparents) once a Twilio account
is connected: `npx supabase secrets set TWILIO_ACCOUNT_SID=... TWILIO_AUTH_TOKEN=... TWILIO_FROM=+1...`.
The in-app switch for this is turned on in v1.1.

---

## For developers

- Expo SDK 58, Expo Router (`src/app`), TypeScript. `npx tsc --noEmit` and `npx expo lint` must pass.
- `src/lib/backend.ts` has two backends behind one interface: `DemoBackend` (AsyncStorage) and `LiveBackend` (Supabase).
  The app picks Live when `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are set.
- `src/lib/logic.ts` holds who-gets-alerted rules; `supabase/functions/notify` mirrors them on the server.
- Row level security keeps each group's data private to its members (checked against a local Postgres).

## Test period, plans and deleting accounts

- Every group made now is a **test family** group (`groups.plan = 'tester'`): everything is free,
  and the Families tab says so. The app can't change a group's plan; only you can, in the Supabase
  Table Editor.
- Paid features stay switched off until the paid launch. The switch is the EAS environment
  variable `EXPO_PUBLIC_PAYWALL=on`; leave it unset for test builds. Test groups keep everything
  free even after it's on.
- **Delete my account** (Families tab for parents, Alerts tab for kids' phones) is required by Apple
  and Google. It needs migration `20261219000000_plans_delete_account.sql`. A parent's sign-in is
  deleted; if they were the last parent in their family, the family and its kids go too, and if that
  was the last family, the whole group goes.
