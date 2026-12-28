// How full a week is (lib/week-full.ts). Run: npx -y tsx@4.19.2 testing/unit/week-full.test.ts
import assert from 'node:assert/strict'
import { weekCell, weekSummary, type WeekBooking } from '@/lib/week-full'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const h = { open: '07:00', close: '22:00' }, week = { mon: h, tue: h, wed: h, thu: h, fri: h, sat: h, sun: null }
const b = (date: string, from: string, to: string, status = 'confirmed', court_id = 'c1'): WeekBooking => ({ court_id, date, start_time: from, end_time: to, status })
const at = (rows: WeekBooking[], date = '2026-12-30', o = {}) => weekCell(rows, week, { courtId: 'c1', date, today: '2026-12-29', nowMin: 600, ...o })
const allDay = (date: string, status = 'confirmed') => Array.from({ length: 10 }, (_, n) => { const t = 420 + n * 90, f = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; return b(date, f(t), f(t + 90), status) })

check('a day booked from open to close is full, unpaid ones included', () => {
  const c = at([...allDay('2026-12-30').slice(0, 9), b('2026-12-30', '20:30', '22:00', 'pending')])
  assert.equal(c.state, 'full'); assert.equal(c.games, 10); assert.equal(c.unpaid, 1); assert.equal(c.openMin, 0)
})
check('one gap: not full, and the gap is found; cancelled games and other courts do not count', () => {
  const c = at([...allDay('2026-12-30').filter((_, n) => n !== 4), b('2026-12-30', '13:00', '14:30', 'cancelled'), b('2026-12-30', '13:00', '14:30', 'confirmed', 'c2')])
  assert.equal(c.state, 'part'); assert.equal(c.games, 9); assert.deepEqual(c.gaps, [{ from: 780, to: 870 }]); assert.equal(c.openMin, 90)
})
check('a gap too short to book (15 min) does not stop a day being full', () => { assert.equal(at([b('2026-12-30', '07:15', '22:00')]).state, 'full') })
check('today: only time still to come is open; a past day has none', () => {
  const t = at([b('2026-12-29', '12:00', '13:00')], '2026-12-29', { nowMin: 610 })
  assert.deepEqual(t.gaps, [{ from: 630, to: 720 }, { from: 780, to: 1320 }]); assert.equal(at([], '2026-12-28').openMin, 0); assert.equal(at([], '2026-12-28').state, 'part')
})
check('closed days and courts blocked all day are neither full nor open', () => {
  assert.equal(at([], '2027-01-03').state, 'closed')
  const c = at([b('2026-12-30', '07:00', '22:00', 'blocked')]); assert.equal(c.state, 'blocked'); assert.equal(c.canSellMin, 0); assert.equal(c.games, 0)
})
check('overlapping rows and a game ending at midnight are counted once, inside opening hours', () => {
  const c = at([b('2026-12-30', '20:00', '00:00'), b('2026-12-30', '20:00', '21:00')]); assert.equal(c.bookedMin, 120); assert.deepEqual(c.gaps, [{ from: 420, to: 1200 }])
})
const w = { first: '2026-12-28', last: '2027-01-02', today: '2026-12-29' }, days = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']
const cells = (skip = '') => days.map(d => at(allDay(d).filter((_, n) => !(d === skip && n === 9)), d))
check('the week: Full house only when every court and day is full', () => {
  const s = weekSummary(cells(), w); assert.equal(s.title, 'Full house'); assert.equal(s.pct, 100); assert.equal(s.line, '60 games this week. Nothing left to sell.')
})
check('…one gap makes it Nearly full, never 100%, and says what is left', () => {
  const s = weekSummary(cells('2026-12-31'), w); assert.equal(s.title, 'Nearly full'); assert.equal(s.pct, 98); assert.equal(s.line, '59 games this week. 1.5 hours left.'); assert.equal(s.tight, true)
})
check('…a gap already gone by: Full from here', () => { const s = weekSummary(cells('2026-12-28'), w); assert.equal(s.title, 'Full from here'); assert.equal(s.pct, 98) })
check('…a week that is over, an empty one, a quiet one and a closed one', () => {
  assert.equal(weekSummary([at([b('2026-12-30', '07:00', '14:30')])], { first: '2026-12-01', last: '2026-12-07', today: '2026-12-29' }).title, '50% booked')
  assert.deepEqual([weekSummary([at([])], w).title, weekSummary([at([])], w).line], ['No games yet', '15 hours to sell'])
  assert.equal(weekSummary([at([b('2026-12-30', '18:00', '19:00')])], w).line, '1 game this week. 14 hours still open.')
  assert.equal(weekSummary([at([], '2027-01-03')], w).title, 'Closed')
})
console.log(`\n${pass} passed, 0 failed`)
