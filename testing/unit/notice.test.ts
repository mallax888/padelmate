import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { noticeOf } from '../../lib/notice'
import { inviteMessage } from '../../lib/invite-message'

const is = (type: string, message: string, title: string, detail: string, group?: string) => {
  const n = noticeOf(type, message)
  assert.deepEqual([n.title, n.detail], [title, detail], type)
  if (group) assert.equal(n.group, group, type)
}
// The words each sender writes, as they are saved.
is('split_paid:/mybookings?open=1', 'Cara paid their share of $26.25 for Mon, 11 Jan at 2:00 pm.', 'Cara paid $26.25', 'Mon, 11 Jan at 2:00 pm', 'money')
is('split_paid', 'Cara paid their share of $26.25', 'Cara paid $26.25', 'Their share of your game', 'money')
is('split_request:/x', 'Ben Carter booked Court 1 on Mon, 11 Jan at 2:00 pm with you. Your share is $26.25.', '$26.25 to pay', 'Ben Carter booked you in: Court 1 on Mon, 11 Jan at 2:00 pm', 'money')
is('split_request', 'Ben is requesting $30.00', '$30.00 to pay', 'Ben is requesting $30.00', 'money')
is('split_reminder:/x', '$26.25 still to pay for Court 1 on Mon, 11 Jan', '$26.25 to pay', 'Court 1 on Mon, 11 Jan', 'money')
is('booking_rescheduled:/x', 'The club moved your game: Court 3, Tue, 12 Jan at 6:00 pm (was Court 1, 5:00 pm).', 'The club moved your game', 'Now Court 3, Tue, 12 Jan at 6:00 pm (was Court 1, 5:00 pm)', 'games')
is('booking_cancelled:/mybookings', 'The club cancelled your game on Mon, 11 Jan at 2:00 pm (Court 1). You\u2019re being refunded in full.', 'The club cancelled your game', 'Mon, 11 Jan at 2:00 pm (Court 1). You\u2019re being refunded in full.', 'games')
is('rain_alert:/rain/1', 'Rain likely for your game tomorrow: 80% chance at 6 pm on Court 1. Tap to see what you can do.', 'Rain likely for your game tomorrow', '80% chance at 6 pm on Court 1. Tap to see what you can do.', 'games')
is('chat:abc', 'Mon 11 Jan 2:00 pm · Court 1 · Ben: Anyone got a spare racket?', 'Ben in the game chat', 'Anyone got a spare racket?', 'games')
is('refund:/mybookings', 'Your game got cheaper while you were paying, so $6.57 is going back to your card.', '$6.57 back to your card', 'Your game got cheaper while you were paying.', 'money')
is('join_request:/x', 'Ben asked to join your game: Court 1, Mon, 11 Jan at 2:00 pm. Say yes or no.', 'Ben wants to join', 'Court 1, Mon, 11 Jan at 2:00 pm. Say yes or no.', 'games')
is('invite_joined:/x', 'Ben joined your game on Mon, 11 Jan at 2:00 pm.', 'Ben joined', 'Your game on Mon, 11 Jan at 2:00 pm.', 'games')
is('court_offer', '20% off Mon, 11 Jan, 2:00 – 4:00 pm at Pacific Padel. Book before 1:00 pm.', '20% off courts', 'Mon, 11 Jan, 2:00 – 4:00 pm at Pacific Padel. Book before 1:00 pm.')
is('briefing', 'Today at Pacific Padel. 12 bookings, $840 expected.', 'Today at Pacific Padel', '12 bookings, $840 expected.')
is('game:1', 'Game on! All four are in for Monday. Court 1 is booked.', 'Game on!', 'All four are in for Monday. Court 1 is booked.', 'games')
is('waitlist_open:/x', 'A court just opened at Pacific Padel on Mon, 11 Jan, 2:00 pm. Tap to book it before someone else does.', 'A court just opened', 'Pacific Padel on Mon, 11 Jan, 2:00 pm. Tap to book it before someone else does.', 'games')
is('wallet:/wallet', 'You have $20.00 to play with at Pacific Padel.', 'Padel Wallet', 'You have $20.00 to play with at Pacific Padel.', 'money')
// Rands and other currencies too.
is('split_paid', 'Thabo paid their share of R 120.50', 'Thabo paid R 120.50', 'Their share of your game', 'money')
// Words it doesn't know, and kinds it has never seen: nothing is lost.
is('split_paid', 'Something new was said', 'Share paid', 'Something new was said', 'money')
is('brand_new_kind', 'Something happened.', 'From your club', 'Something happened.')
is('tournament_new', 'Bring a towel', 'Tournament news', 'Bring a towel', 'games')
assert.equal(noticeOf('chat', '').title, 'Game chat')
// Every icon is one the app can draw.
const glyphs = new Set(Array.from(readFileSync('components/ui/Glyph.tsx', 'utf8').matchAll(/^  '?([a-z-]+)'?: /gm)).map(m => m[1]))
for (const m of Array.from(readFileSync('lib/notice.ts', 'utf8').matchAll(/^  .*?: \['.*$/gm))) for (const k of Array.from(m[0].matchAll(/: \['(?:[^'\\]|\\.)*', '([a-z]+)', '/g))) assert.ok(glyphs.has(k[1]), k[1])

const at = { when: 'Mon, 11 Jan at 2:00 pm', court: 'Court 1', venueName: 'Pacific Padel', link: 'https://x/join/abc' }
assert.equal(inviteMessage({ ...at, bold: true, kind: 'spots', left: 3, each: '$26.25' }), '*Padel, Mon 11 Jan at 2:00 pm*\nPacific Padel, Court 1\n\n3 spots left, $26.25 each.\nFirst to pay is in:\nhttps://x/join/abc')
assert.equal(inviteMessage({ ...at, kind: 'spots', left: 1, each: '$26.25' }), 'Padel, Mon 11 Jan at 2:00 pm\nPacific Padel, Court 1\n\n1 spot left, $26.25.\nFirst to pay is in:\nhttps://x/join/abc')
assert.ok(inviteMessage({ ...at, kind: 'saved' }).includes('It\u2019s on me, nothing to pay.\nJoin here:'))
assert.ok(inviteMessage({ ...at, kind: 'game', share: '$26.25' }).includes('Your share is $26.25.\nPay and chat here:'))
console.log('notices and invites: all passed')
