# PadelTech iPhone app

The iPhone app is a native shell around the website (made with **Capacitor**), like the Android app in `android/`.
It opens the PadelTech site full-screen and adds what Apple expects from a real app:

- **Phone alerts through Apple** (game reminders, payments, chat), which tap through to the right page.
- **Sign in with Apple** (Apple requires it, because the website offers Google sign-in; Google itself doesn't work
  inside apps, so the iPhone app shows Apple and email instead).
- A proper app icon, launch screen and an offline screen.

Website changes show up in the app straight away. You only rebuild the app to change its name, icon or settings,
or to send a new version to the App Store.

| Setting | Value |
| --- | --- |
| App name | PadelTech |
| Bundle ID (the app's permanent ID with Apple) | `nz.padeltech.app` |
| Web address it opens | `server.url` in `capacitor.config.json`, now `https://padelclub-nz.vercel.app` |
| Icon (1024 × 1024) | `store-icon-1024.png` (also inside the Xcode project) |

## What you need to do once (in this order)

1. **Apple Developer Program**, joined as Forge Ripple Holdings Limited (needs the company's D-U-N-S number).
2. In **Certificates, Identifiers & Profiles → Identifiers**, register the App ID `nz.padeltech.app` and tick
   **Push Notifications**, **Sign in with Apple** and **Associated Domains**.
3. In **App Store Connect → Apps → +**, create the app: name PadelTech, bundle ID `nz.padeltech.app`, SKU `padeltech`.
4. **Keys** (Certificates, Identifiers & Profiles → Keys → +): make one key with **Apple Push Notifications service
   (APNs)** and **Sign in with Apple** ticked. Download the `.p8` file (you can only download it once) and note its
   Key ID and your Team ID.
5. **App Store Connect → Users and Access → Integrations → App Store Connect API → +**: make an API key with the
   **App Manager** role. Download that `.p8` too and note its Key ID and the Issuer ID.
6. **GitHub → padelmate → Settings → Secrets and variables → Actions → New repository secret**, add:
   - `APPLE_TEAM_ID`: your Team ID
   - `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`: from step 5 (paste the whole `.p8` file as `ASC_KEY_P8`)
7. **Vercel → Settings → Environment Variables (Production)**, add, then redeploy:
   - `APNS_KEY`: the whole `.p8` file from step 4
   - `APNS_KEY_ID`, `APNS_TEAM_ID`: from step 4
   - `APPLE_TEAM_ID`: your Team ID (lets Face ID sign-in work in the app, and links open in it)
   - `NEXT_PUBLIC_APPLE_SIGNIN`: `on` (after step 8)
8. **Supabase → Authentication → Providers → Apple**: switch it on and put `nz.padeltech.app` in *Client IDs*.
9. Run the database change `supabase/migrations/076_native_push.sql` in Supabase's SQL editor.

## Making a build

GitHub → padelmate → **Actions → iPhone app → Run workflow**, type the version (e.g. `1.0.0`) and run it. It
builds on one of GitHub's Macs (about 15 minutes) and sends the build to **TestFlight** in App Store Connect.
From there: add testers (you, Jonesy) to try it on your phones, then **submit for review** when you're happy.

You don't need a Mac. To change the app's settings, edit `capacitor.config.json` and run `npm install && npx cap sync ios`
in this folder (any computer with Node.js).

## Switching the web address (e.g. to padeltech.co.nz)

Change `server.url` in `capacitor.config.json` and the two `padelclub-nz.vercel.app` lines in
`ios/App/App/App.entitlements`, then make a new build. Keep the old address working for a few weeks.
