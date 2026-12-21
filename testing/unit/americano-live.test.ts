import assert from 'node:assert/strict'
import { addPoint, isComplete, validScore, spokenScore, numberWord, parseSpoken, standings, roundDoneText, nextRoundText, matchDoneText, type LMatch } from '../../lib/americano-live'

// Taps
let s = { a: 0, b: 0 }
for (let i = 0; i < 14; i++) s = addPoint(s, 1, 24)
for (let i = 0; i < 9; i++) s = addPoint(s, 2, 24)
assert.deepEqual(s, { a: 14, b: 9 }); assert.equal(isComplete(s, 24), false)
s = addPoint(s, 1, 24); assert.deepEqual(s, { a: 15, b: 9 }); assert.equal(isComplete(s, 24), true)
assert.deepEqual(addPoint(s, 2, 24), s, 'no points after the last one')
assert.equal(validScore({ a: 15, b: 9 }, 24), true); assert.equal(validScore({ a: 15, b: 10 }, 24), false); assert.equal(validScore({ a: -1, b: 3 }, 24), false)

// Read-back
assert.equal(spokenScore({ a: 14, b: 9 }), 'Fourteen, nine'); assert.equal(spokenScore({ a: 12, b: 12 }), 'Twelve all'); assert.equal(numberWord(21), 'twenty-one')

// What the scorer said
const names = { one: ['Cara Other', 'Ben Fisher'], two: ['Alice Lee', 'Dan K'] }
assert.deepEqual(parseSpoken('15 9', names), { kind: 'set', score: { a: 15, b: 9 } })
assert.deepEqual(parseSpoken('Fifteen nine', names), { kind: 'set', score: { a: 15, b: 9 } })
assert.deepEqual(parseSpoken('twenty one three', names), { kind: 'set', score: { a: 21, b: 3 } })
assert.deepEqual(parseSpoken('twenty-one, three', names), { kind: 'set', score: { a: 21, b: 3 } })
assert.deepEqual(parseSpoken('fourteen all', names), { kind: 'set', score: { a: 14, b: 14 } })
assert.deepEqual(parseSpoken('love four', names), { kind: 'set', score: { a: 0, b: 4 } })
assert.deepEqual(parseSpoken('Point Cara', names), { kind: 'point', team: 1 })
assert.deepEqual(parseSpoken('point to Alice', names), { kind: 'point', team: 2 })
assert.deepEqual(parseSpoken('Dan', names), { kind: 'point', team: 2 })
assert.deepEqual(parseSpoken('point team two', names), { kind: 'point', team: 2 })
assert.deepEqual(parseSpoken('point blue', names), { kind: 'point', team: 1 })
assert.deepEqual(parseSpoken('undo', names), { kind: 'undo' })
assert.deepEqual(parseSpoken('oops take that back', names), { kind: 'undo' })
assert.equal(parseSpoken('nice shot', names), null)
assert.equal(parseSpoken('', names), null)

// Leaderboard with who moved
const P = ['a', 'b', 'c', 'd'].map(id => ({ id, name: id.toUpperCase() }))
const m = (round: number, a: number, b: number, t1: [string, string], t2: [string, string], done = true): LMatch => ({ round, done, a, b, t1, t2 })
const ms = [m(1, 15, 9, ['a', 'b'], ['c', 'd']), m(2, 4, 20, ['a', 'c'], ['b', 'd'])]
const st = standings(P, ms)
assert.equal(st[0].id, 'b'); assert.equal(st[0].points, 35); assert.equal(st[0].rank, 1)
assert.deepEqual(st.map(r => [r.id, r.points, r.rank, r.move]), [['b', 35, 1, 0], ['d', 29, 2, 1], ['a', 19, 3, -2], ['c', 13, 4, -1]], 'places moved since round 1')
assert.ok(standings(P, [m(1, 15, 9, ['a', 'b'], ['c', 'd'])]).every(r => r.move === 0), 'no arrows after one round')
const live = standings(P, [...ms, m(3, 0, 0, ['a', 'd'], ['b', 'c'], false)])
assert.equal(live[0].id, 'b', 'a match still being played does not count')

// The announcer
assert.equal(roundDoneText(3, [{ id: 'b', name: 'Ben', points: 58, played: 3, won: 2, rank: 1, move: 2 }, { id: 'c', name: 'Cara', points: 55, played: 3, won: 2, rank: 2, move: 1 }], false), 'Round 3 is done. Ben leads with 58 points, Cara second on 55.')
assert.match(roundDoneText(7, [{ id: 'b', name: 'Ben', points: 99, played: 7, won: 5, rank: 1, move: 0 }], true), /^That's the last round\. Ben wins with 99 points/)
assert.equal(nextRoundText(4, [{ court: 'Court 1', t1: ['Cara', 'Dan'], t2: ['Ben', 'Eve'] }], ['Alice']), 'Round 4 is ready. Court 1: Cara and Dan against Ben and Eve. Sitting out: Alice.')
assert.equal(matchDoneText('Court 2', ['Cara', 'Ben'], ['Alice', 'Dan'], { a: 15, b: 9 }), 'Court 2: Cara and Ben win, fifteen nine.')
console.log('americano-live: all passed')
