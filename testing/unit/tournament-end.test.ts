import assert from 'node:assert/strict'
import { needsResults, isStale, endSummary, endedOf, endedLine, STALE_DAYS } from '../../lib/tournament-end'

const live = (date: string) => ({ status: 'in_progress', date })
assert.equal(needsResults(live('2026-12-06'), '2026-12-06'), false, 'on the day it is live')
assert.equal(needsResults(live('2026-12-06'), '2026-12-07'), true, 'the day after it needs results')
assert.equal(needsResults({ status: 'completed', date: '2026-12-06' }, '2026-12-20'), false)
assert.equal(needsResults({ status: 'draft', date: '2026-12-06' }, '2026-12-20'), false)
assert.equal(STALE_DAYS, 7)
assert.equal(isStale(live('2026-12-06'), '2026-12-12'), false, '6 days on: not yet')
assert.equal(isStale(live('2026-12-06'), '2026-12-13'), true, '7 days on: the job ends it')
assert.equal(isStale(live('2026-12-28'), '2027-01-04'), true, 'across the new year')

assert.deepEqual(endSummary([]), { scored: 0, unplayed: 0, afterRound: 0 })
assert.deepEqual(endSummary([{ status: 'completed', round_number: 1 }, { status: 'completed', round_number: 2 }, { status: 'pending', round_number: 3 }]), { scored: 2, unplayed: 1, afterRound: 2 })

assert.equal(endedOf({ settings: {} }), null)
assert.equal(endedOf({ settings: null }), null)
const e = { early: true, afterRound: 3, scored: 6, auto: false, at: 'x' }
assert.deepEqual(endedOf({ settings: { ended: e } }), e)
assert.equal(endedLine(e), 'Ended early after round 3')
assert.equal(endedLine({ ...e, scored: 0 }), 'Ended with no results')
assert.equal(endedLine({ ...e, early: false }), 'Finished')
console.log('tournament end: all passed')
