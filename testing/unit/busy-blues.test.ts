// The blues every "how full" chart shares: deeper is busier, against the club's own busiest time.
import test from 'node:test'
import assert from 'node:assert/strict'
import { busiestOf, busyLook, BUSY_BLUES, BUSY_KEY, NO_GAMES } from '../../lib/busy-blues'

const step = (v: number | null, most: number) => BUSY_BLUES.findIndex(b => b[0] === busyLook(v, most).background)

test('a quiet club still has a deepest blue, and each quarter is a step', () => {
  assert.deepEqual([1, 4, 5, 8, 12, 13, 16].map(v => step(v, 16)), [0, 0, 1, 1, 2, 3, 3])
  assert.deepEqual([1, 25, 26, 50, 75, 76, 100].map(v => step(v, 100)), [0, 0, 1, 1, 2, 3, 3])
})
test('no games is grey, closed is see-through, and nothing played anywhere is all grey', () => {
  assert.equal(busyLook(0, 40).background, NO_GAMES)
  assert.equal(busyLook(null, 40).background, 'transparent')
  assert.equal(busyLook(0, 0).background, NO_GAMES)
  assert.equal(busiestOf([[null, 0], [null, 7]]), 7)
  assert.equal(busiestOf([]), 0)
})
test('the key runs from grey to the deepest, and every step is darker than the one before', () => {
  const light = (h: string) => [1, 3, 5].reduce((n, i) => n + parseInt(h.slice(i, i + 2), 16), 0)
  assert.equal(BUSY_KEY.length, 5)
  BUSY_BLUES.forEach((b, i) => { if (i) assert.ok(light(b[0]) < light(BUSY_BLUES[i - 1][0])) })
})
