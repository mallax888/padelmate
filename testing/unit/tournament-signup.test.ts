import assert from 'node:assert/strict'
import { gotASpot, holdsSpot, spotsTaken, spotsLeft, waitingList, waitPosition, signupState, fullRefund, offerEnds, validSignup, refundWord, type Entry } from '../../lib/tournament-signup'

const now = Date.parse('2026-12-24T10:00:00Z')
const ago = (min: number) => new Date(now - min * 60000).toISOString()
const e = (id: string, status: Entry['status'], createdMinAgo = 5, offeredUntil: string | null = null): Entry => ({ id, user_id: 'u' + id, status, created_at: ago(createdMinAgo), offered_until: offeredUntil })

// Ten people join in the same moment with three spots left (one already on the list): the first three get in, whoever looks first
const rush = Array.from({ length: 10 }, (_, i) => e(String(i), 'paying', 1 - i / 100))
assert.deepEqual(rush.map(x => gotASpot(4, x, ['guest'], rush, now)), rush.map((_, i) => i < 3), 'spots go in the order people joined')
assert.deepEqual(rush.map(x => gotASpot(4, x, ['guest'], [...rush].reverse(), now)), rush.map((_, i) => i < 3), '...however the list comes back')
assert.equal(gotASpot(4, rush[2], ['guest', 'u0'], rush, now), true, 'someone ahead who is on the list already is counted once')
assert.equal(gotASpot(4, rush[2], ['guest'], [e('o', 'offered', 0, new Date(now + 60000).toISOString()), ...rush], now), false, 'a spot held for someone off the waiting list counts')
assert.equal(gotASpot(null, rush[9], [], rush, now), true, 'no limit: everyone gets in')

// Spots
assert.equal(holdsSpot(e('1', 'paid'), now), true)
assert.equal(holdsSpot(e('2', 'paying', 10), now), true, 'paying holds the spot for 30 minutes')
assert.equal(holdsSpot(e('3', 'paying', 45), now), false, '...then lets it go')
assert.equal(holdsSpot(e('4', 'offered', 5, new Date(now + 3600000).toISOString()), now), true)
assert.equal(holdsSpot(e('5', 'offered', 5, new Date(now - 60000).toISOString()), now), false, 'an expired offer holds nothing')
assert.equal(holdsSpot(e('6', 'waiting'), now), false)
const list = [e('1', 'paid'), e('2', 'paying', 10), e('3', 'paying', 45), e('4', 'offered', 5, new Date(now + 3600000).toISOString()), e('6', 'waiting')]
assert.equal(spotsTaken(10, list, now), 12, 'roster (incl. paid and desk-added) + fresh paying + live offer')
assert.equal(spotsLeft(16, 12), 4); assert.equal(spotsLeft(12, 14), 0); assert.equal(spotsLeft(null, 5), null)

// Waiting list order
const w = [e('a', 'waiting', 30), e('b', 'waiting', 50), e('c', 'paid', 60), e('d', 'waiting', 10)]
assert.deepEqual(waitingList(w).map(x => x.id), ['b', 'a', 'd'])
assert.equal(waitPosition(w, 'ua'), 2); assert.equal(waitPosition(w, 'uc'), null)

// Open or closed
const s = { signupOpen: true, entryCents: 2500, maxPlayers: 16, closesAt: new Date(now + 86400000).toISOString(), refundHours: 24, membersOnly: false, waitlist: true, prizes: null }
assert.equal(signupState(s, 'draft', now), 'open')
assert.equal(signupState(s, 'in_progress', now), 'closed', 'closes once play starts')
assert.equal(signupState({ ...s, closesAt: ago(1) }, 'draft', now), 'closed')
assert.equal(signupState({ ...s, signupOpen: false }, 'draft', now), 'off')

// Refunds and offers
const start = now + 30 * 3600000
assert.equal(fullRefund(start, 24, now), true); assert.equal(fullRefund(start, 48, now), false); assert.equal(fullRefund(start, 0, now), true)
assert.equal(offerEnds(now, null, null), now + 2 * 3600000)
assert.equal(offerEnds(now, now + 3600000, null), now + 3600000, 'never past sign-ups closing')

// The form
assert.deepEqual(validSignup({ entryDollars: '25', maxPlayers: '16', refundHours: 24 }), { value: { signupOpen: true, entryCents: 2500, maxPlayers: 16, closesAt: null, refundHours: 24, membersOnly: false, waitlist: true, prizes: null } })
assert.ok('error' in validSignup({ entryDollars: -5 })); assert.ok('error' in validSignup({ maxPlayers: 2 }))
assert.equal(refundWord(24), '1 day before'); assert.equal(refundWord(48), '2 days before'); assert.equal(refundWord(12), '12 h before'); assert.equal(refundWord(0), 'Until play starts')
console.log('tournament-signup: all passed')
