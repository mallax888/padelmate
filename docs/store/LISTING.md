# PadelTech: App Store and Google Play listing

Everything both stores ask for, ready to paste. Screenshots are in `docs/store/screenshots/`, made from the real app with
made-up players and a made-up club. To make them again after the look changes:
`CMD="node testing/store-shots.mjs" testing/run-parallel.sh`. The app is iPhone-only for now, so no iPad screenshots.

## Names and short text

| Field | Apple | Google Play |
| --- | --- | --- |
| App name (30 characters max) | PadelTech | PadelTech: Book Padel Courts |
| Subtitle (Apple, 30) / Short description (Google, 80) | Book courts. Play. Connect. | Book padel courts, split the cost, find a game and join tournaments. |
| Category | Sports | Sports |
| Price | Free | Free |

**Promotional text (Apple, 170, can change any time without review):**
Book a padel court in seconds, split the cost with your group, and find players at your level. Now with live Americano scoring and tournaments.

**Keywords (Apple, 100, comma-separated, no spaces):**
padel,court,booking,tennis,americano,mexicano,tournament,league,club,split,players,game,sport,racket

## Description (both stores)

PadelTech is the easiest way to play padel.

BOOK IN SECONDS
See every free court at your club, pick a time and pay. Your booking is confirmed straight away, with directions and a calendar reminder.

SPLIT THE COST
Add your friends and everyone pays their own share. PadelTech reminds anyone who hasn't paid, so you're not chasing money.

FIND A GAME
Tell us when you're free and we'll match you with three players at your level. Or join an open game someone else has started.

TOURNAMENTS AND LEAGUES
Sign up for Americano, Mexicano, round robins and knockouts. Follow live scores round by round, and see the final results with the podium.

GAME CHAT
Every booking has its own chat for your group: who's bringing balls, who's running late, and a quick rematch.

ALWAYS IN THE LOOP
Reminders before you play, a heads-up if rain is coming for outdoor courts, and a note the moment someone pays their share.

FOR CLUBS
Club teams run the day from the same app: today's courts, check-ins, members, prices, payouts and reports.

PadelTech is free for players. You pay the club's court price when you book.

## Links

| Field | Value |
| --- | --- |
| Support URL | https://padelclub-nz.vercel.app/contact |
| Marketing URL | https://padelclub-nz.vercel.app |
| Privacy policy URL | https://padelclub-nz.vercel.app/privacy |
| Account deletion (Google asks for it) | https://padelclub-nz.vercel.app/delete-account |

Swap the address for padeltech.co.nz once the domain is set up.

## Age rating

Answer **no** to everything about violence, sexual content, gambling, drugs and horror. Then:

- **User-generated content / players can talk to each other:** yes (game chat). There's a Report button and mute in every
  chat, which both stores require.
- **Unrestricted web access:** no.

Expected result (a content rating, not our minimum age, which is 16): **Apple 13+** (because people can message each other; Apple's ratings are now 4+, 9+, 13+, 16+ and 18+),
**Google: Teen / PEGI 12** for the same reason.

## Privacy answers

What PadelTech collects, linked to the person's account, never used for tracking or advertising, never sold:

| Data | Why | Apple label | Google data safety |
| --- | --- | --- | --- |
| Name, email, mobile number | Account, booking confirmations, reminders | Contact Info | Personal info |
| Profile photo, chat messages | Shown to other players | User Content | Photos, Messages |
| Bookings and payments made | Booking history, refunds, receipts | Purchases | Purchase history |
| Account ID | Signing in | Identifiers (User ID) | App activity / IDs |
| Crash reports | Fixing bugs (Sentry) | Diagnostics (crash data) | App info and performance |

- **Card details:** taken by Stripe on Stripe's own page. PadelTech never sees or stores them.
- **Location:** the phone's exact position is used only on the phone to sort clubs by distance. For someone with no home
  club, the rough city of their internet connection puts nearby clubs first; it's used for that page and not kept. Neither
  is stored, so neither counts as "collected".
- **Data is encrypted in transit:** yes. **People can ask for their data to be deleted:** yes, in the app (Delete my account).

## Notes for Apple's reviewers

Apple's reviewers must be able to log in. Before submitting, make a demo player account on the live site (with a
real email you can open), book one court at a test club so there's something to see, and paste these in App Store
Connect → App Review Information:

> Demo account: (email) / (password)
> PadelTech books real padel courts at partner clubs. Payments are for courts played in person, so they go through
> Stripe, not in-app purchase (guideline 3.1.3(e)). Sign in with Apple is offered alongside email. Phone alerts remind
> players before their game and when friends pay their share.

Google Play asks for the same demo account under **App access**.

## Google Play extras

- **Feature graphic (1024 × 500):** `docs/store/feature-graphic.png`
- **App icon (512 × 512):** `public/icons/icon-v7-512.png`
- **Target audience:** 16 and over (tick 16–17 and 18+), the same as our terms and privacy page. Younger players are booked by a parent or guardian.
- **Ads:** none.
- **Content rating questionnaire:** as in "Age rating" above.
