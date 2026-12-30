// Sending a result (lib/result-entry.ts): who can be on which side, and the score boxes.
import assert from 'node:assert/strict'
import { pairings, readSets } from '@/lib/result-entry'

const four = pairings(['me', 'a', 'b', 'c'])
assert.deepEqual(four, [[['me', 'a'], ['b', 'c']], [['me', 'b'], ['a', 'c']], [['me', 'c'], ['a', 'b']]], 'four players: three ways to pair up, me always on side one')
assert.deepEqual(pairings(['me', 'a']), [[['me'], ['a']]], 'two players: one a side')
assert.ok(pairings(['me', 'a', 'b']).every(([x, y]) => x.length === 2 && y.length === 1 && x[0] === 'me'))
const box = (t1: string, t2: string) => ({ t1, t2 })
assert.deepEqual(readSets([box('6', '4'), box('', ''), box('', '')]), { sets: [{ t1: 6, t2: 4 }] }, 'empty sets are left out')
assert.deepEqual(readSets([box('', ''), box('', '')]), { sets: [] }, 'no score is fine')
assert.deepEqual(readSets([box('6', '0')]), { sets: [{ t1: 6, t2: 0 }] })
assert.deepEqual(readSets([box('6', '4'), box('6', '')]), { error: 'Fill in both scores for set 2, or leave it empty.' }, 'a half-filled set is asked about, never read as 6-0')
console.log('result entry: all passed')
