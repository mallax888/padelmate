// How full the courts were, and which empty times to fill (lib/busy-times.ts), with the wording Takings shares.
// Run: npx -y tsx@4.19.2 testing/unit/busy-times.test.ts
import assert from 'node:assert/strict'
import { busiestHour, busyTimes, cellOf, inDateOrder, timesToFill, versus } from '@/lib/busy-times'
import { paidGroups, periodRange, previousRange, rangeWords } from '@/lib/report-rules'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const h = { open: '07:00', close: '22:00' }, week = { mon: h, tue: h, wed: h, thu: h, fri: h, sat: h, sun: null }
const today = '2026-12-30', range = periodRange('7', today), before = previousRange(range), courts = [{ id: 'c1', name: 'Court 1' }, { id: 'c2', name: 'Court 2' }]
let id = 0
const bk = (date: string, from: string, to: string, o = {}) => ({ id: `b${++id}`, court_id: 'c1', date, start_time: `${from}:00`, end_time: `${to}:00`, status: 'confirmed', price_nzd: 60, user_id: 'u1', ...o })
const run = (bookings: any[], o: any = {}) => busyTimes({ bookings, splits: [], members: [], courts, week, today, range, before, ...o })
const at = (r: ReturnType<typeof run>, day: number, hour: number) => r.heat[day][r.hours.indexOf(hour)]

check('a game from 7:00 to 8:30 fills 7 am and half of 8 am, not just the hour it starts', () => {
  const r = run([bk('2026-12-28', '07:00', '08:30')]) // a Monday, one of two courts
  assert.deepEqual([at(r, 0, 7), at(r, 0, 8), at(r, 0, 9)], [50, 25, 0])
})
check('every court booked is 100%, and a closed day has no figure', () => {
  const r = run([bk('2026-12-28', '10:00', '11:00'), bk('2026-12-28', '10:00', '11:00', { court_id: 'c2' })])
  assert.equal(at(r, 0, 10), 100); assert.equal(at(r, 6, 10), null)
})
check('cancelled, unpaid, blocked and older games are left out', () => {
  const r = run([bk('2026-12-28', '10:00', '11:00', { status: 'cancelled' }), bk('2026-12-28', '10:00', '11:00', { status: 'pending' }), bk('2026-12-28', '10:00', '11:00', { status: 'blocked' }), bk('2026-12-21', '10:00', '11:00')])
  assert.deepEqual([at(r, 0, 10), r.bookings], [0, { value: 0, previous: 1 }])
})
check('players counts everyone who shared the game, once each', () => {
  const g = bk('2026-12-28', '10:00', '11:00'), g2 = bk('2026-12-29', '10:00', '11:00')
  assert.equal(run([g, g2], { splits: [{ booking_id: g.id, user_id: 'u2' }, { booking_id: g2.id, user_id: 'u2' }, { booking_id: g2.id, user_id: null }] }).players.value, 2)
})
check('the days in a week add up to the bookings', () => { const r = run([bk('2026-12-24', '10:00', '11:00'), bk('2026-12-30', '10:00', '11:00')]); assert.equal(r.trend.length, 7); assert.equal(r.trend.reduce((t, x) => t + x.bookings, 0), r.bookings.value) })
check('members: new, on a plan, still playing, drifting', () => {
  const m = (i: string, created_at: string, membership_tier = 'casual') => ({ id: i, full_name: i, created_at, membership_tier })
  const r = run([bk('2026-12-28', '10:00', '11:00')], { members: [m('u1', '2026-06-01T00:00:00Z', 'club'), m('u2', '2026-06-01T00:00:00Z'), m('u3', '2026-12-29T00:00:00Z')] })
  assert.deepEqual([r.newMembers.value, r.activeMembers, r.retention, r.drifting.map(d => d.id)], [1, 1, 50, ['u2']])
})
check('compared in plain amounts, never a silly percentage', () => assert.deepEqual([versus({ value: 9, previous: 0 }), versus({ value: 40, previous: 46 }, true), versus({ value: 5, previous: 4 }, true), versus({ value: 3, previous: 3 })], ['▲ 9', '▼ 6 points', '▲ 1 point', 'No change']))
check('the busiest hour', () => { assert.deepEqual(busiestHour(run([bk('2026-12-28', '18:00', '19:00')])), { day: 0, hour: 18, pct: 50 }); assert.equal(busiestHour(run([])), null) })

const slot = (date: string, from: string, potential: number, empty = 4) => ({ date, from, to: `${Number(from.slice(0, 2)) + 1}:00`, courts: 4, empty, fillPct: 0, potential, kind: 'quiet' as const })
check('a time that usually fills by itself comes after a quiet one worth a bit less', () => {
  const r = run([0, 1].flatMap(c => [bk('2026-12-26', '10:00', '11:00', { court_id: courts[c].id })])) // Saturday 10 am is always full
  const out = timesToFill([slot('2027-01-02', '10:00', 320), slot('2027-01-04', '14:00', 280)], r, () => false, 5)
  assert.deepEqual(out.map(s => [s.date, s.usual]), [['2027-01-04', 0], ['2027-01-02', 100]])
})
check('a time too soon to offer goes last, and lists read in date order', () => {
  const a = slot('2026-12-30', '20:00', 900), c = slot('2027-01-04', '14:00', 280), out = timesToFill([a, c], run([]), s => s === a, 5)
  assert.deepEqual(out.map(s => s.soon), [false, true]); assert.equal(inDateOrder(out)[0].date, '2026-12-30'); assert.equal(cellOf(c), '0-14')
})
check('dates in words', () => assert.deepEqual([rangeWords(periodRange('30', today), today), rangeWords(periodRange('60', today), today), rangeWords(periodRange('30', '2027-01-15'), '2027-01-15')], ['1 to 30 December', '1 November to 30 December', '17 December 2026 to 15 January']))
check('how people paid: grouped, nothing lost, unknown ways kept', () => {
  const m = (method: string, revenue: number, bookings = 1) => ({ method, revenue, bookings }), rows = [m('card', 100, 2), m('credits', 20), m('gift', 5.5), m('counter', 30), m('bitcoin', 1)]
  const g = paidGroups(rows); assert.deepEqual(g.map(x => [x.key, x.revenue]), [['card', 100], ['wallet', 25.5], ['desk', 30], ['other', 1]])
})
console.log(`\n${pass} passed, 0 failed`)
