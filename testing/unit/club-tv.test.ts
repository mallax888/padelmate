import assert from 'node:assert/strict'
import { screensNow, turnIndex, freeHours, isNight, smartQr, spotsWords, cleanShow, layoutFlip, type TvTournament, type TvEvent } from '../../lib/club-tv'

const T = (o: Partial<TvTournament>): TvTournament => ({ id: 'x', name: 'X', status: 'draft', date: '2027-02-05', startTime: null, lastResultMs: null, ...o })
const today = '2027-02-05', now = 1_800_000_000_000
// Nothing on: the club screen
assert.deepEqual(screensNow([T({ startTime: '19:00' })], today, 17 * 60, now), [])
// 30 minutes before: starting soon, until it starts (or two hours past the time)
assert.deepEqual(screensNow([T({ id: 'a', startTime: '18:30' })], today, 18 * 60, now), [{ kind: 'soon', id: 'a' }])
assert.deepEqual(screensNow([T({ id: 'a', startTime: '18:30' })], today, 20 * 60 + 30, now), [{ kind: 'soon', id: 'a' }])
assert.deepEqual(screensNow([T({ id: 'a', startTime: '18:30' })], today, 20 * 60 + 31, now), [])
assert.deepEqual(screensNow([T({ id: 'a', startTime: '18:30', date: '2027-02-06' })], today, 18 * 60, now), [], 'another day')
assert.deepEqual(screensNow([T({ id: 'a' })], today, 18 * 60, now), [], 'no start time, no countdown')
// Live, and the champion screen for 20 minutes after the last result
assert.deepEqual(screensNow([T({ id: 'l', status: 'in_progress', date: '2026-01-01' })], today, 0, now), [{ kind: 'live', id: 'l' }], 'live whatever the date')
assert.deepEqual(screensNow([T({ id: 'c', status: 'completed', lastResultMs: now - 19 * 60000 })], today, 0, now), [{ kind: 'champion', id: 'c' }])
assert.deepEqual(screensNow([T({ id: 'c', status: 'completed', lastResultMs: now - 21 * 60000 })], today, 0, now), [])
// Order: live, champion, soon; and turns of 15 seconds
const many = screensNow([T({ id: 's', startTime: '18:30' }), T({ id: 'c', status: 'completed', lastResultMs: now - 60000 }), T({ id: 'l', status: 'in_progress' })], today, 18 * 60, now)
assert.deepEqual(many.map(x => x.id), ['l', 'c', 's'])
assert.equal(turnIndex(1, now), 0); assert.equal(turnIndex(2, 0), 0); assert.equal(turnIndex(2, 15000), 1); assert.equal(turnIndex(2, 30000), 0)

// Free courts: whole hours from now, hours with nothing free left out
const day = { open: '07:00', close: '22:00' }
const busy = [{ court_id: 'c1', start_time: '19:00', duration_minutes: 90 }, { court_id: 'c2', start_time: '19:00', duration_minutes: 60 }]
assert.deepEqual(freeHours(['c1', 'c2'], busy, day, 18 * 60 + 10, 3), [{ time: '20:00', free: 1 }, { time: '21:00', free: 2 }])
assert.deepEqual(freeHours(['c1', 'c2'], [], null, 600), [], 'closed')
assert.deepEqual(freeHours(['c1'], [{ court_id: 'c1', start_time: '07:00', duration_minutes: 900 }], day, 420), [], 'fully booked')

// Night: from 15 minutes after closing until 30 minutes before opening; a closed day is night all day
assert.equal(isNight(day, 12 * 60), false); assert.equal(isNight(day, 22 * 60 + 14), false); assert.equal(isNight(day, 22 * 60 + 15), true)
assert.equal(isNight(day, 6 * 60 + 29), true); assert.equal(isNight(day, 6 * 60 + 30), false); assert.equal(isNight(null, 12 * 60), true)

// The QR code: tonight's event if it's taking entries with room, else court booking
const E = (o: Partial<TvEvent>): TvEvent => ({ id: 'e', name: 'Friday Americano', date: today, startTime: '18:30', spotsLeft: 4, signupOpen: true, membersOnly: false, ...o })
assert.deepEqual(smartQr([E({})], today, 'club'), { path: '/tournaments/e', title: 'Join Friday Americano', sub: '4 spots left' })
assert.equal(smartQr([E({ spotsLeft: 0 })], today, 'club').path, '/c/club', 'full: book a court instead')
assert.equal(smartQr([E({ membersOnly: true })], today, 'club').path, '/c/club', 'members only: not on a public screen')
assert.equal(smartQr([E({ date: '2027-02-06' })], today, 'club').title, 'Book a court', 'tomorrow is not tonight')
assert.equal(smartQr([E({ spotsLeft: null })], today, 'club').sub, 'Taking entries now')
assert.deepEqual(spotsWords(E({ spotsLeft: 3 })), { text: '3 spots left', tone: 'hot' })
assert.deepEqual(spotsWords(E({ spotsLeft: 9 })), { text: '9 spots left', tone: 'open' })
assert.deepEqual(spotsWords(E({ spotsLeft: 0 })), { text: 'Full', tone: 'full' })
assert.deepEqual(spotsWords(E({ signupOpen: false })), { text: 'Entries closed', tone: 'full' })
assert.deepEqual(spotsWords(E({ membersOnly: true })), { text: 'Members', tone: 'members' })

// Choices default to on; the sides swap every four minutes
assert.deepEqual(cleanShow(null), { events: true, courts: true, qr: true })
assert.deepEqual(cleanShow({ courts: false, qr: 'x' }), { events: true, courts: false, qr: true })
assert.equal(layoutFlip(0), false); assert.equal(layoutFlip(240000), true); assert.equal(layoutFlip(480000), false)
console.log('club tv: all good')
