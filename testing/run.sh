#!/usr/bin/env bash
# Run every check against the local copy (start it first with testing/up.sh). Prints one line per test file.
cd "$(dirname "$0")/.."; fails=0
run() { out=$("$@" 2>&1); code=$?; echo "$out" > "/tmp/padelmate-$(basename "${@: -1}" | cut -d. -f1).out"; echo "$(echo "$out" | tail -1)  ·  ${@: -1}"; [ $code -ne 0 ] && { echo "$out" | grep FAIL; fails=1; }; }
run npx -y tsx@4.19.2 testing/unit/logic.test.ts
run npx -y tsx@4.19.2 testing/unit/insights.test.ts
run npx -y tsx@4.19.2 testing/unit/hire.test.ts
run npx -y tsx@4.19.2 testing/unit/first-come.test.ts
run npx -y tsx@4.19.2 testing/unit/phone.test.ts
run npx -y tsx@4.19.2 testing/unit/find-game.test.ts
run npx -y tsx@4.19.2 testing/unit/multi-club.test.ts
run npx -y tsx@4.19.2 testing/unit/multi-club.test.ts
run npx -y tsx@4.19.2 testing/unit/gift.test.ts
run node testing/links-check.mjs
run npx -y tsx@4.19.2 testing/unit/money.test.ts
run npx -y tsx@4.19.2 testing/unit/lessons.test.ts
run npx -y tsx@4.19.2 testing/unit/money-tab.test.ts
run npx -y tsx@4.19.2 testing/unit/sms.test.ts
run npx -y tsx@4.19.2 testing/unit/fee-changes.test.ts
run npx -y tsx@4.19.2 testing/unit/fee-statement.test.ts
run npx -y tsx@4.19.2 testing/unit/owner-start.test.ts
run npx -y tsx@4.19.2 testing/unit/starter-pack.test.ts
run npx -y tsx@4.19.2 testing/unit/court-busy.test.ts
run npx -y tsx@4.19.2 testing/unit/new-clubs.test.ts
run npx -y tsx@4.19.2 testing/unit/ideas.test.ts
run npx -y tsx@4.19.2 testing/unit/badges.test.ts
run npx -y tsx@4.19.2 testing/unit/assetlinks.test.ts
run npx -y tsx@4.19.2 testing/unit/chat.test.ts
run npx -y tsx@4.19.2 testing/unit/leagues.test.ts
run npx -y tsx@4.19.2 testing/unit/weather.test.ts
run npx -y tsx@4.19.2 testing/unit/rain.test.ts
run npx -y tsx@4.19.2 testing/unit/americano-live.test.ts
run npx -y tsx@4.19.2 testing/unit/tv-board.test.ts
run npx -y tsx@4.19.2 testing/unit/club-tv.test.ts
run npx -y tsx@4.19.2 testing/unit/numbers.test.ts
run npx -y tsx@4.19.2 testing/unit/platform-numbers.test.ts
run npx -y tsx@4.19.2 testing/unit/payback.test.ts
run npx -y tsx@4.19.2 testing/unit/your-area.test.ts
run npx -y tsx@4.19.2 testing/unit/club-calculator.test.ts
run npx -y tsx@4.19.2 testing/unit/tournament-signup.test.ts
run npx -y tsx@4.19.2 testing/unit/tournament-end.test.ts
run npx -y tsx@4.19.2 testing/unit/notify-links.test.ts
run npx -y tsx@4.19.2 testing/unit/new-player-home.test.ts
run npx -y tsx@4.19.2 testing/unit/launch-checklist.test.ts
for t in walk-all privacy picker fixes tournaments ladders book-and-pay clubs-live batch3 coming-soon board-timeline owner-insights regular-card pay-look invite-and-bell getting-started final-check google-mobiles no-shift polish gift-cards free-invite usual-link phone-sweep dark-mode cron-jobs money-adds-up desk-no-money lessons roles money-tab manager-setup texts page-widths fee-safety two-doors starter-pack emails look-and-play settings-board logo member-price card-sizes club-clock mobile-required job-dates no-tampering phone-speed book-instant new-club new-club-create back-links club-link-signup back-everywhere ideas helpers players-levels photos delete-account chat leagues cover play-opening small-phone players-view chat-tab more-menu find-game several-clubs weather rain americano-live typed-address tournament-signup why-not message-links launch-checklist admin-view tournament-end ticket-buttons notification-links notification-landings checkout-email late-share-refund hire released-court new-player-home look-consistency first-come club-tv numbers court-agenda platform-numbers club-calculator finish-paying payback your-area; do run node testing/e2e/$t.mjs; done
exit $fails
