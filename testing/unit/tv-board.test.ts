import assert from 'node:assert/strict'
import { stillInIt, ordinal, resultText, tvBoard, medal } from '../../lib/tv-html'
import type { LiveState } from '../../lib/americano-live-server'

assert.equal(ordinal(1), '1st'); assert.equal(ordinal(2), '2nd'); assert.equal(ordinal(3), '3rd'); assert.equal(ordinal(4), '4th')
assert.equal(ordinal(11), '11th'); assert.equal(ordinal(12), '12th'); assert.equal(ordinal(21), '21st'); assert.equal(ordinal(23), '23rd')
assert.equal(resultText(['Grant H.', 'Gavin M.'], ['Neil D.', 'Tama R.'], 16, 8), 'Grant H. & Gavin M. win 16–8')
assert.equal(resultText(['Grant H.', 'Gavin M.'], ['Neil D.', 'Tama R.'], 9, 15), 'Neil D. & Tama R. win 15–9')
assert.equal(resultText(['Grant H.', 'Gavin M.'], ['Neil D.', 'Tama R.'], 12, 12), 'Grant & Gavin and Neil & Tama draw 12–12')
assert.match(medal(40, 7), /aria-label="3rd"/, 'anything past 3rd still gets bronze when tied into the medals')

const row = (id: string, points: number, rank: number, won = 0) => ({ id, name: id.toUpperCase() + '.', points, played: 3, won, rank, move: 0 })
const base = (over: Partial<LiveState>): LiveState => ({
  id: 't', name: 'Friday <b>', club: 'Club', status: 'in_progress', round: 4, totalRounds: 4, target: 24, scoring: 'both', rotation: false, liveReady: true,
  rows: [row('a', 50, 1), row('b', 40, 2), row('c', 30, 3), row('d', 10, 4)], courts: [], sitting: [], firstNames: {}, rounds: [], mine: [], venueSlug: 'x', manage: false, ...over,
})
const court = (ids: string[], a: number, b: number, done = false) => ({ matchId: 'm' + ids.join(''), court: 'Court 1', round: 4, t1: ['A.', 'B.'] as [string, string], t2: ['C.', 'D.'] as [string, string], f1: ['A', 'B'] as [string, string], f2: ['C', 'D'] as [string, string], score: { a, b }, done, version: 1, started: true, ids })

// Final round: A (50) and B (40) against C (30) and D (10), 4–4 so far
let s = base({ courts: [court(['a', 'b', 'c', 'd'], 4, 4)] })
// A is sure of 54. B can reach 40 + 20 = 60, C 30 + 20 = 50 (not enough), D 30.
assert.deepEqual(stillInIt(s)!.map(r => r.id), ['a', 'b'])
s = base({ courts: [court(['a', 'b', 'c', 'd'], 2, 1)] })
// A is sure of 52; C can still reach 30 + 22 = 52 (level), D only 32.
assert.deepEqual(stillInIt(s)!.map(r => r.id), ['a', 'b', 'c'])
s = base({ courts: [court(['a', 'b', 'c', 'd'], 20, 1)] })
assert.deepEqual(stillInIt(s)!.map(r => r.id), ['a'], 'A is sure of 70; B can only reach 63')
s = base({ courts: [court(['a', 'c', 'b', 'd'], 20, 1)] })
assert.deepEqual(stillInIt(s)!.map(r => r.id), ['a'], 'A is out of reach')
assert.equal(stillInIt(base({ round: 3, courts: [court(['a', 'b', 'c', 'd'], 4, 4)] })), null, 'only in the final round')

// The board: names are escaped, live shows courts, finished shows the champion card and medals
let html = tvBoard(base({ round: 3, courts: [court(['a', 'b', 'c', 'd'], 9, 7)] }))
assert.ok(html.includes('Friday &lt;b&gt;') && !html.includes('Friday <b>'))
assert.ok(html.includes('data-testid="live-court"') && html.includes('LIVE') && html.includes('Round'))
assert.equal((html.match(/data-testid="live-row"/g) ?? []).length, 4)
html = tvBoard(base({ round: 4, courts: [court(['a', 'b', 'c', 'd'], 4, 4)] }))
assert.ok(html.includes('Final round') && html.includes('data-testid="still-in"') && html.includes('A. &middot; B.'))
html = tvBoard(base({ status: 'completed', rows: [row('a', 50, 1, 4), row('b', 50, 2, 3), row('c', 30, 3), row('d', 30, 3)] }))
assert.ok(html.includes('data-testid="live-winner"') && html.includes('CHAMPION') && html.includes('FINISHED'))
assert.ok(html.includes('Level on 50 with B.') && html.includes('A. won more matches'), 'a tie on points says why')
assert.ok(html.includes('Joint 3rd'), 'tied for 3rd')
assert.equal((html.match(/aria-label="3rd"/g) ?? []).length >= 3, true, 'bronze for both tied 3rd places (cards + list)')
html = tvBoard(base({ status: 'completed', rows: [row('a', 50, 1, 4), row('b', 50, 1, 4), row('c', 30, 3)] }))
assert.ok(html.includes('JOINT CHAMPION'))
// Same board twice gives the same fingerprint (the screen only redraws when something changed)
const sig = (h: string) => h.match(/data-sig="([0-9a-z]+)"/)![1]
assert.equal(sig(tvBoard(base({}))), sig(tvBoard(base({}))))
assert.notEqual(sig(tvBoard(base({}))), sig(tvBoard(base({ rows: [row('a', 51, 1)] }))))
console.log('tv board: all good')
