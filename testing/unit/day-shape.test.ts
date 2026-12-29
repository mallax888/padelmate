// The chart beside the calendar: how full each hour is, and which times are really free.
import assert from 'node:assert/strict'
import { dayShape, fullWord, type BusyRow } from '../../lib/court-busy'
const D = '2027-01-06', row = (court_id: string, start_time: string, duration_minutes: number, date = D): BusyRow => ({ court_id, date, start_time, duration_minutes })
const at = (h: number) => h * 60
let s = dayShape([], D, ['a', 'b'], at(7), at(22))
assert.equal(s.hours.length, 15); assert.ok(s.hours.every(h => h.full === 0)); assert.deepEqual(s.free, [at(17), at(18), at(19)]); assert.equal(s.evening, true)
s = dayShape([row('a', '18:00', 90), row('b', '18:00', 60), row('a', '09:00', 60, '2027-01-07')], D, ['a', 'b'], at(7), at(22))
const h = (n: number) => s.hours.find(x => x.at === at(n))!.full
assert.equal(h(18), 1, 'both courts taken'); assert.equal(h(19), 0.25, 'half an hour of one court'); assert.equal(h(9), 0, 'another day does not count')
assert.deepEqual(s.free, [at(17), at(19), at(20)], 'six is full, so it is not offered')
s = dayShape([], D, ['a'], at(7), at(22), at(20))
assert.deepEqual(s.free, [at(20) + 30], 'today at 8 pm: only what is still to come, and it fits before closing')
s = dayShape([row('a', '17:00', 300)], D, ['a'], at(7), at(22))
assert.equal(s.evening, false); assert.deepEqual(s.free, [at(7), at(8), at(9)], 'no evening left: the rest of the day')
s = dayShape([row('a', '07:00', 900)], D, ['a'], at(7), at(22)); assert.deepEqual(s.free, [], 'full')
assert.deepEqual([0, 0.3, 0.8].map(fullWord), ['quiet', 'filling up', 'nearly full'])
console.log('day shape: all passed')
