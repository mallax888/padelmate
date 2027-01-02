#!/usr/bin/env bash
# Run every check against the local copy (start it first with testing/up.sh). Prints one line per test file.
cd "$(dirname "$0")/.."; fails=0
# SHARD=2/4 runs only the 2nd of 4 parts (testing/run-parallel.sh runs all the parts side by side).
n=0; mine() { [ -z "${SHARD:-}" ] && return 0; n=$((n+1)); [ $(( (n-1) % ${SHARD#*/} + 1 )) -eq "${SHARD%/*}" ]; }
run() { mine || return 0; out=$("$@" 2>&1); code=$?; echo "$out" > "/tmp/padelmate-$(basename "${@: -1}" | cut -d. -f1).out"; echo "$(echo "$out" | tail -1)  ·  ${@: -1}"; [ $code -ne 0 ] && { echo "$out" | grep FAIL; fails=1; }; }
unit() { [ -n "${ONLY:-}" ] || run npx -y tsx@4.19.2 "$@"; }
unit testing/unit/logic.test.ts
unit testing/unit/game-reminder.test.ts
unit testing/unit/guide.test.ts
unit testing/unit/plan-renewal.test.ts
unit testing/unit/booking-rule.test.ts
unit testing/unit/notice.test.ts
unit testing/unit/insights.test.ts
unit testing/unit/hire.test.ts
unit testing/unit/first-come.test.ts
unit testing/unit/phone.test.ts
unit testing/unit/apns.test.ts
unit testing/unit/result-entry.test.ts
unit testing/unit/multi-club.test.ts
unit testing/unit/multi-club.test.ts
unit testing/unit/gift.test.ts
run node testing/links-check.mjs
unit testing/unit/money.test.ts
unit testing/unit/lessons.test.ts
unit testing/unit/money-tab.test.ts
unit testing/unit/sms.test.ts
unit testing/unit/fee-changes.test.ts
unit testing/unit/fee-statement.test.ts
unit testing/unit/owner-start.test.ts
unit testing/unit/starter-pack.test.ts
unit testing/unit/court-busy.test.ts
unit testing/unit/keep-going.test.ts
unit testing/unit/self-heal.test.ts
unit testing/unit/new-clubs.test.ts
unit testing/unit/ideas.test.ts
unit testing/unit/badges.test.ts
unit testing/unit/assetlinks.test.ts
unit testing/unit/chat.test.ts
unit testing/unit/leagues.test.ts
unit testing/unit/weather.test.ts
unit testing/unit/usual-day.test.ts
unit testing/unit/day-shape.test.ts
unit testing/unit/rain.test.ts
unit testing/unit/americano-live.test.ts
unit testing/unit/tv-board.test.ts
unit testing/unit/club-tv.test.ts
unit testing/unit/numbers.test.ts
unit testing/unit/platform-numbers.test.ts
unit testing/unit/payback.test.ts
unit testing/unit/your-area.test.ts
unit testing/unit/club-calculator.test.ts
unit testing/unit/tournament-signup.test.ts
unit testing/unit/tournament-end.test.ts
unit testing/unit/match-names.test.ts
unit testing/unit/notify-links.test.ts
unit testing/unit/new-player-home.test.ts
unit testing/unit/launch-checklist.test.ts
unit testing/unit/week-full.test.ts
unit testing/unit/hours-picture.test.ts
unit testing/unit/busy-times.test.ts
unit testing/unit/free-spots.test.ts
unit testing/unit/ball-boy.test.ts
unit testing/unit/courtside.test.ts
unit testing/unit/wallet.test.ts
for t in walk-all pull-down board-details chats on-time booking-steps keep-going normal-letters self-heal team-phone near-me who-won-page home-change right-place back-rule back-from-chat back-to-booking change-once keep-your-place samsung-dark moved-gear busy-evening break-in who-playing new-looks event-pages today-hours pc-layouts four-pages pay-twice plans-lessons-hire events-money club-team signin-alerts privacy date-step board-bookings courts-page club-login busy-takings big-club home-lines ball-boy ball-boy-screens picker fixes tournaments ladders book-and-pay clubs-live batch3 coming-soon board-timeline owner-insights regular-card pay-look invite-and-bell getting-started final-check google-mobiles no-shift polish gift-cards free-invite usual-link phone-sweep dark-mode cron-jobs money-adds-up desk-no-money lessons roles money-tab manager-setup texts page-widths fee-safety two-doors starter-pack emails look-and-play opened-booking settings-board logo member-price card-sizes club-clock mobile-required job-dates no-tampering phone-speed book-instant new-club new-club-create back-links club-link-signup back-everywhere ideas helpers players-levels photos delete-account chat leagues cover play-opening small-phone players-view chat-tab more-menu find-game several-clubs weather rain americano-live typed-address tournament-signup why-not message-links launch-checklist older-pages guide import-list renew-plan booked-rule settings-panels admin-view tournament-end ticket-buttons notification-links notification-landings told invite-look checkout-email late-share-refund hire released-court new-player-home look-consistency first-come club-tv numbers court-agenda platform-numbers club-calculator finish-paying payback your-area native-app text-fits first-clues still-behind roster-names popups full-week move-tells move-list wallet; do
  [ -n "${ONLY:-}" ] && [[ " $ONLY " != *" $t "* ]] && continue; [[ " ${SKIP:-} " == *" $t "* ]] && continue
  run node testing/e2e/$t.mjs
done
exit $fails
