import assert from 'node:assert/strict'
import { heldByOther, holdUntil, isOpenSeat, seatFreeFor, spotSummary, spotsLeftLine, HOLD_MINUTES } from '../../lib/first-come'

const now = Date.parse('2027-01-05T10:00:00Z')
const open = { id: 'a', user_id: null, status: 'pending', invite_token: 't1' }
const taken = { id: 'b', user_id: 'ben', status: 'paid', invite_token: 't2' }
const held = { id: 'c', user_id: null, status: 'pending', invite_token: 't3', held_by: 'cara', held_until: new Date(now + 5 * 60_000).toISOString() }
const lapsed = { ...held, id: 'd', invite_token: 't4', held_until: new Date(now - 60_000).toISOString() }
const gone = { id: 'e', user_id: null, status: 'cancelled', invite_token: 't5' }

assert.equal(isOpenSeat(open), true)
assert.equal(isOpenSeat(taken), false)
assert.equal(isOpenSeat(gone), false)
assert.equal(heldByOther(held, 'alice', now), true, 'someone else is paying for it')
assert.equal(heldByOther(held, 'cara', now), false, 'your own hold is yours')
assert.equal(heldByOther(lapsed, 'alice', now), false, 'a hold that ran out is free again')
assert.equal(seatFreeFor(held, 'alice', now), false)
assert.equal(seatFreeFor(held, 'cara', now), true)
assert.equal(seatFreeFor(lapsed, 'alice', now), true)

assert.deepEqual(spotSummary([open, taken, held, gone], 'alice', now), { total: 3, filled: 1, open: 1, held: 1 })
assert.deepEqual(spotSummary([open, taken, held], 'cara', now), { total: 3, filled: 1, open: 2, held: 0 })
assert.equal(spotsLeftLine(1), '1 spot left')
assert.equal(spotsLeftLine(3), '3 spots left')
assert.equal(Date.parse(holdUntil(now)) - now, HOLD_MINUTES * 60_000)
console.log('first come rules ok')
