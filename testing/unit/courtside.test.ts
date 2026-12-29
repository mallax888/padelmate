// Courtside rules (lib/courtside.ts). Run: npx -y tsx@4.19.2 testing/unit/courtside.test.ts
import assert from 'node:assert/strict'
import { canRing, courtOut, rightNow, ringNext, type Helper } from '@/lib/courtside'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const h = { open: '07:00', close: '22:00' }, week = { mon: h, tue: h, wed: h, thu: h, fri: h, sat: h, sun: h }, D = '2027-03-06'
const g = (id: string, court_id: string, from: string, to: string, status = 'confirmed', date = D) => ({ id, court_id, date, start_time: from, end_time: to, status })
const courts = [{ id: 'c1', type: 'indoor' }, { id: 'c2', type: 'indoor' }, { id: 'c3', type: 'outdoor' }, { id: 'c4', type: 'indoor' }]
const out = (games: any[], o: any = {}) => courtOut({ court: 'c2', courts, games, week, date: D, nowMin: 1020, ...o }).map(r => `${r.id}:${r.court}:${r.shift}`)

check('same time on another court, the same kind first', () => { assert.deepEqual(out([g('a', 'c2', '18:00', '19:30')]), ['a:c1:0']); assert.deepEqual(out([g('a', 'c2', '18:00', '19:30'), g('x', 'c1', '18:00', '19:00'), g('y', 'c4', '19:00', '20:00')]), ['a:c3:0']) })
check('no court at the same time: half an hour later, then earlier', () => {
  const full = ['c1', 'c3', 'c4'].map(c => g('f' + c, c, '17:30', '18:30'))
  assert.deepEqual(out([g('a', 'c2', '18:00', '19:00'), ...full]), ['a:c1:30'])
  const later = ['c1', 'c3', 'c4'].map(c => g('l' + c, c, '18:30', '21:00')); assert.deepEqual(out([g('a', 'c2', '18:00', '19:00'), ...later]), ['a:c1:-30'])
})
check('never more than an hour, never before now, never past closing', () => {
  const full = ['c1', 'c3', 'c4'].map(c => g('f' + c, c, '17:00', '22:00')); assert.deepEqual(out([g('a', 'c2', '18:00', '19:00'), ...full]), ['a:null:0'])
  assert.deepEqual(out([g('a', 'c2', '21:00', '22:00'), ...['c1', 'c3', 'c4'].map(c => g('f' + c, c, '20:45', '22:00'))]), ['a:null:0'])
})
check('two games never get the same spot, and a same-time spot isn\'t wasted on a game that had to move anyway', () => {
  const games = [g('a', 'c2', '17:00', '18:00'), g('b', 'c2', '18:00', '19:00'), ...['c1', 'c3', 'c4'].map(c => g('f' + c, c, '17:00', '18:00')), g('p', 'c3', '18:00', '19:00'), g('q', 'c4', '18:00', '19:00')]
  assert.deepEqual(out(games), ['a:null:0', 'b:c1:0'])
})
check('a game being played now, blocked time, cancelled games and other days are left alone', () => assert.deepEqual(out([g('now', 'c2', '16:30', '18:00'), g('b', 'c2', '18:00', '19:00', 'blocked'), g('c', 'c2', '19:00', '20:00', 'cancelled'), g('d', 'c2', '18:00', '19:00', 'confirmed', '2027-03-07')]), []))
const SAT = 6, eight = 20 * 60, sam: Helper = { id: 's', name: 'Sam' }, jo: Helper = { id: 'j', name: 'Jo' }, ring = (o: any = {}) => ringNext({ helpers: [sam, jo], rung: [], taken: false, nowMs: 1e9, day: SAT, min: eight, ...o })
check('the first person rings straight away, the next after five minutes, then round again', () => {
  assert.deepEqual(ring(), { ring: sam }); assert.deepEqual(ring({ rung: [{ id: 's', at: 1e9 - 120000 }] }), { wait: 180000 })
  assert.deepEqual(ring({ rung: [{ id: 's', at: 1e9 - 300000 }] }), { ring: jo }); assert.deepEqual(ring({ rung: [{ id: 's', at: 1e9 - 600000 }, { id: 'j', at: 1e9 - 300000 }] }), { ring: sam })
})
check('someone has it: nobody else is rung. Nobody on call: said at once', () => { assert.equal(ring({ taken: true }), 'done'); assert.equal(ring({ helpers: [{ ...sam, days: [1, 2, 3, 4, 5] }] }), 'nobody'); assert.equal(ring({ helpers: [] }), 'nobody') })
check('hours that cross midnight belong to the night they began', () => { const late: Helper = { id: 'l', name: 'L', days: [6], from: 18 * 60, to: 60 }; assert.deepEqual([canRing(late, 6, eight), canRing(late, 0, 30), canRing(late, 0, eight), canRing(late, 6, 30)], [true, true, false, false]) })
const now = (o: any = {}) => rightNow({ databaseOk: true, jobsRanMinAgo: 5, paid: 10, failed: 0, alertsSent: 20, alertsFailed: 0, ...o }).map(s => s.state).join()
check('right now: one bad card is a card; several with nobody getting through is trouble', () => { assert.equal(now(), 'ok,ok,ok'); assert.equal(now({ failed: 2, paid: 0 }), 'ok,ok,ok'); assert.equal(now({ failed: 4, paid: 1 }), 'ok,trouble,ok'); assert.equal(now({ failed: 4, paid: 9 }), 'ok,ok,ok') })
check('right now: it says so when it can\'t tell, and when jobs have stopped', () => { assert.equal(now({ paid: 0 }), 'ok,unknown,ok'); assert.equal(now({ jobsRanMinAgo: null }), 'ok,ok,trouble'); assert.equal(now({ databaseOk: false, jobsRanMinAgo: 90 }), 'trouble,ok,trouble') })
console.log(`\n${pass} passed, 0 failed`)
