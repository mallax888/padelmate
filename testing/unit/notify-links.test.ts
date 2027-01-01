import assert from 'node:assert/strict'
import { destinationFor, baseType, withLink } from '../../lib/notify-links'
import { pushBody } from '../../lib/push'

assert.equal(withLink('split_reminder', '/mybookings?open=abc'), 'split_reminder:/mybookings?open=abc')
assert.equal(baseType('split_reminder:/mybookings?open=abc'), 'split_reminder')
assert.equal(baseType('chat:123'), 'chat')
assert.equal(baseType('refund'), 'refund')
// A link inside the notification wins.
assert.equal(destinationFor('split_reminder:/mybookings?open=abc'), '/mybookings?open=abc')
assert.equal(destinationFor('tournament_ended:/tournaments/t1'), '/tournaments/t1')
assert.equal(destinationFor('rain_alert:/rain/b1'), '/rain/b1')
// Chat and open games as before.
assert.equal(destinationFor('chat:g1'), '/chat/g1')
assert.equal(destinationFor('game:m1'), '/find-a-game/match/m1')
// "X is requesting $30" (no link possible) opens the first share you owe, not Find a game.
assert.equal(destinationFor('split_request'), '/mybookings?open=owed')
// Older notifications without a link still go somewhere sensible, never Find a game for money or bookings.
for (const t of ['split_reminder', 'split_paid', 'booking_rescheduled', 'booking_moved_indoors', 'rain_alert', 'refund', 'share_cover_due', 'regular_payment']) assert.equal(destinationFor(t), '/mybookings', t)
for (const t of ['tournament_ended', 'tournament_joined', 'tournament_offer']) assert.equal(destinationFor(t), '/tournaments', t)
assert.equal(destinationFor('league_entry'), '/leagues')
assert.equal(destinationFor('open_play_alert'), '/find-a-game')
// Saying "send it again from Record match" opens Record match.
assert.equal(destinationFor('result_rejected'), '/record-match')
// A phone alert is never cut off in the middle of a word.
assert.equal(pushBody('Short one.'), 'Short one.')
const long = pushBody('Your booking for Court 1 on Mon, 11 Jan at 2:00 pm wasn\u2019t paid for within 20 minutes, so the court was released and you haven\u2019t been charged. Book again if you still want it, any time you like.')
assert.ok(long.length <= 178 && /[a-z]\u2026$/.test(long) && !/ \u2026$/.test(long), long)
console.log('notify links: all passed')
