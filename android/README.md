# PadelTech Android app

The Android app is a thin wrapper around the website. It opens the PadelTech site full-screen in
Chrome's engine (a "Trusted Web Activity"), so:

- it looks exactly like the website, with the right colours (Samsung Internet's forced dark mode no longer applies), and
- every change to the website shows up in the app straight away. You only rebuild the app to change its
  name, icon, colours or web address, or to publish a new version to Google Play.

It was made with Google's tool **Bubblewrap**. Everything about the app is in one file:
[`twa-manifest.json`](twa-manifest.json). The rest of this folder is generated from it.

| Setting | Value |
| --- | --- |
| App name | PadelTech |
| Package id (the app's permanent ID on Google Play) | `nz.padeltech.app` |
| Web address it opens | `host` in `twa-manifest.json`, now `padelclub-nz.vercel.app` |
| Signing key file | `padeltech-upload.keystore` (never in git, see below) |
| Notifications | On: web push notifications from the site show as app notifications |

## The signing key: keep it safe

Every Android app is "signed" with a key file. We made a test **upload key**:

- `padeltech-upload.keystore` (the key file) and its password.
- **Keep both somewhere safe, such as a password manager.** They are deliberately not in GitHub.
- When you join Google Play you will turn on **Play App Signing** (it is on by default). Google then
  holds the real release key; this file is only the key you use to *upload* new versions. If it is ever
  lost, Google can reset it, so it is not a disaster, but it takes a few days.

## Rebuilding the app

You need a computer with Node.js and Java 17, plus the Android SDK (Bubblewrap offers to download
the SDK the first time). Then:

1. Copy `padeltech-upload.keystore` into this `android` folder.
2. If you are publishing a new version to Google Play, raise `appVersionCode` by 1 (and `appVersionName`,
   e.g. `1.0.1`) in `twa-manifest.json`. Google Play refuses a version number it has seen before.
3. Run:

   ```bash
   cd android
   ./build.sh
   ```

   It asks for the key password (or reads `BUBBLEWRAP_KEYSTORE_PASSWORD` and `BUBBLEWRAP_KEY_PASSWORD`).

It makes two files in this folder:

- `app-release-signed.apk`: install directly on a phone, for testing.
- `app-release-bundle.aab`: upload to Google Play.

Neither goes into GitHub.

## Switching the web address (e.g. to padeltech.co.nz)

1. In `twa-manifest.json`, change **one line**:

   ```json
   "host": "padeltech.co.nz",
   ```

   `build.sh` copies the new address into the icon and other links for you.
2. Make sure the new address already serves the website, including `/.well-known/assetlinks.json` (see
   the next section; the same settings work on any address).
3. Raise `appVersionCode` by 1, run `./build.sh`, and upload the new `.aab` to Google Play.

Phones still on the old version keep opening the old address until they update, so keep the old address
working (or redirecting) for a few weeks.

## Settings for the website (Vercel, or any host)

The app only opens full-screen (without a browser address bar at the top) once the website vouches for
it at `https://<web address>/.well-known/assetlinks.json`. The website builds that file from two
settings. In Vercel: Project → Settings → Environment Variables (Production), then redeploy.

| Name | Value |
| --- | --- |
| `ANDROID_PACKAGE_NAME` | `nz.padeltech.app` |
| `ANDROID_SHA256_FINGERPRINTS` | `2C:72:06:96:5B:99:2B:50:42:07:6A:D9:0D:29:7B:92:69:97:F3:4C:E8:03:19:D4:87:4D:75:3A:8D:2C:35:5E` |

That fingerprint belongs to the test upload key. It is public information, not a password.

Once the app is on Google Play, add Google's key as well: in Play Console go to **Test and release →
App integrity → App signing**, copy the **SHA-256 certificate fingerprint** of the *App signing key*,
and add it after a comma:

```
2C:72:...:35:5E,AB:CD:...:EF
```

Without these settings the file is an empty list (`[]`). The app still works, but shows a thin browser
bar at the top.

To check, open `https://padelclub-nz.vercel.app/.well-known/assetlinks.json` in a browser; it should
show `nz.padeltech.app` and the fingerprint(s).

## Installing the test app on an Android phone (for Jonesy)

1. Send `app-release-signed.apk` to the phone (email, WhatsApp, Google Drive, …) and tap it.
2. Android asks whether to allow installs from that app (e.g. Gmail or Files). Tap **Settings**, turn on
   **Allow from this source**, go back, and tap **Install**. This is needed once.
3. Open **PadelTech** from the home screen.

When the app later comes from Google Play, uninstall this test copy first: Google signs its copy with a
different key, so Android will not update one with the other.

## Google Play: what will be needed

Nothing has been published or signed up for yet. When ready:

1. **Developer account** at play.google.com/console, as an **organisation** in the company name
   **Forge Ripple Holdings Limited** (one-off fee, USD 25). Google asks for:
   - a **D-U-N-S number** for Forge Ripple Holdings Limited. It is free from Dun & Bradstreet (search "D-U-N-S
     number New Zealand"), and can take a couple of weeks, so apply first;
   - a company website, contact email and phone, and identity verification for the account holder.
2. **Create the app** in Play Console: name PadelTech, app (not game), free.
3. **Internal testing** (Test and release → Testing → Internal testing): add testers' Gmail addresses,
   upload `app-release-bundle.aab`, and roll it out. Testers get a link to install from Play. Leave
   **Play App Signing** on. Then add Google's fingerprint to Vercel (see above).
4. **Store listing**:
   - short description (up to 80 characters), e.g. "Book courts, find a game and meet padel players.";
   - full description;
   - app icon 512 × 512: [`store_icon.png`](store_icon.png) in this folder;
   - feature graphic 1024 × 500;
   - at least 2 phone screenshots (take them on a phone with the app open);
   - **privacy policy URL**: `https://padelclub-nz.vercel.app/privacy` (later `https://padeltech.co.nz/privacy`).
5. **App content** forms (Policy → App content):
   - **Content rating**: fill in the questionnaire (a sports booking app with chat between players).
   - **Data safety**: what the app collects. For PadelTech that is roughly: name, email and phone (account),
     profile photo, booking and match history, and payments (handled by Stripe; card details never touch
     PadelTech). Data is sent over HTTPS, and users can ask for deletion. Check against the privacy policy.
   - Target audience, ads (none), and account deletion: Google requires a web link where people can ask
     to delete their account.
6. When internal testing looks good, promote to **closed testing**, then **production**. New personal
   accounts need a 14-day closed test with at least 12 testers first; organisation accounts usually do not.

## For developers

- `twa-manifest.json` is the source of truth; `build.sh` runs `bubblewrap update` (regenerates the
  Gradle project from it) and `bubblewrap build` (signed APK and AAB). Edit the manifest, not the
  generated files, or the next update overwrites them.
- `build.sh` keeps `iconUrl`, `maskableIconUrl`, `monochromeIconUrl`, `webManifestUrl` and `fullScopeUrl` in
  step with `host`. The icons are downloaded from the live site at build time (`public/icons/*-v7*.png`).
- The notification icon is `public/icons/icon-monochrome-v7-512.png` (white ball on transparent; Android
  draws notification icons as a single-colour shape).
- Asset links route: `app/.well-known/assetlinks.json/route.ts`, logic in `lib/assetlinks.ts`, test in
  `testing/unit/assetlinks.test.ts`.
