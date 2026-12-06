// The Money tab's sums (lib/money-tab.ts): periods and their comparisons, money in however it was paid (prepaid
// counted when used), where bookings came from, how full the courts were, the bars, and running costs.
// Run: npx -y tsx@4.19.2 testing/unit/money-tab.test.ts
import assert from 'node:assert/strict'
import { computeMoneyTab, rangesFor, sourceOf, type TabBooking } from '@/lib/money-tab'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
let n = 0
const b = (date: string, price: number, extra: Partial<TabBooking> = {}): TabBooking => ({ id: 'b' + (++n), date, status: 'confirmed', price_nzd: price, payment_method: 'card', start_time: '10:00:00', end_time: '11:00:00', ...extra })
const none = new Set<string>()
const TODAY = '2026-12-10' // a Thursday

check('periods: today vs the same day last week; week from Monday; month vs the same days last month', () => {
  assert.deepEqual(rangesFor('today', TODAY).prevRange, { from: '2026-12-03', to: '2026-12-03', days: 1 })
  const w = rangesFor('week', TODAY); assert.equal(w.range.from, '2026-12-07'); assert.equal(w.range.days, 4); assert.equal(w.prevRange.to, '2026-12-03')
  const m = rangesFor('month', '2026-03-31'); assert.equal(m.prevRange.from, '2026-02-01'); assert.equal(m.prevRange.to, '2026-02-28'); assert.equal(m.prevLabel, 'February')
})
check('money in: every way of paying, prepaid counted when used, refunds and cancellations left out', () => {
  const t = computeMoneyTab({ period: 'month', today: TODAY, openPlay: none, viaLink: none, capacity: {}, monthlyCosts: null, bookings: [
    b('2026-12-01', 80), b('2026-12-02', 60, { payment_method: 'gift' }), b('2026-12-03', 40, { payment_method: 'credits' }),
    b('2026-12-04', 50, { payment_method: 'counter' }), b('2026-12-05', 80, { refund_cents: 3000 }), b('2026-12-06', 80, { status: 'cancelled' }),
    b('2026-12-11', 80), b('2026-11-05', 70) ] })
  assert.equal(t.money, 280); assert.equal(t.bookings, 5)
  assert.deepEqual(t.paid.map(p => [p.kind, p.amount]), [['card', 130], ['gift', 60], ['desk', 50], ['credits', 40]])
  assert.equal(t.prevMoney, 70); assert.equal(t.moneyChange, 300)
})
check('where bookings came from: lessons, regulars, offers, walk-ins, open play, the club link, else the app', () => {
  const open = new Set(['o']), link = new Set(['u-link'])
  assert.equal(sourceOf({ ...b(TODAY, 1), coach_id: 'c', regular_id: 'r' }, open, link), 'lessons')
  assert.equal(sourceOf({ ...b(TODAY, 1), regular_id: 'r' }, open, link), 'regulars')
  assert.equal(sourceOf({ ...b(TODAY, 1), notes: 'Walk-in: Sam · +6421000000' }, open, link), 'walkin')
  assert.equal(sourceOf({ ...b(TODAY, 1), id: 'o' }, open, link), 'open')
  assert.equal(sourceOf({ ...b(TODAY, 1), user_id: 'u-link' }, open, link), 'link')
  assert.equal(sourceOf(b(TODAY, 1), open, link), 'app')
})
check('courts full: booked minutes over open court minutes', () => {
  const t = computeMoneyTab({ period: 'today', today: TODAY, openPlay: none, viaLink: none, monthlyCosts: null,
    capacity: { [TODAY]: 600, '2026-12-03': 600 }, bookings: [b(TODAY, 10), b(TODAY, 10, { start_time: '12:00:00', end_time: '13:30:00' }), b('2026-12-03', 10)] })
  assert.equal(t.full, 25); assert.equal(t.prevFull, 10); assert.equal(t.fullChange, 15)
})
check('bars: a week has seven days; a month has its weeks, later ones empty', () => {
  const w = computeMoneyTab({ period: 'week', today: TODAY, openPlay: none, viaLink: none, capacity: {}, monthlyCosts: null, bookings: [b('2026-12-08', 40), b('2026-12-01', 25)] })
  assert.equal(w.bars.length, 7); assert.equal(w.bars[1].now, 40); assert.equal(w.bars[1].before, 25); assert.equal(w.bars[5].now, 0)
  const m = computeMoneyTab({ period: 'month', today: TODAY, openPlay: none, viaLink: none, capacity: {}, monthlyCosts: null, bookings: [b('2026-12-09', 40), b('2026-11-09', 30), b('2026-11-20', 99)] })
  assert.deepEqual(m.bars.map(x => x.label), ['1–7', '8–14', '15–21', '22–28', '29–31'])
  assert.equal(m.bars[1].now, 40); assert.equal(m.bars[1].before, 30); assert.equal(m.bars[2].now, 0); assert.equal(m.bars[2].before, 99)
})
check('running costs spread over the days so far; yes or not yet', () => {
  const t = computeMoneyTab({ period: 'week', today: TODAY, openPlay: none, viaLink: none, capacity: {}, monthlyCosts: 3100, bookings: [b('2026-12-08', 500)] })
  assert.equal(t.costs, 400); assert.equal(t.left, 100); assert.equal(t.answer, 'yes')
  const u = computeMoneyTab({ period: 'week', today: TODAY, openPlay: none, viaLink: none, capacity: {}, monthlyCosts: 31000, bookings: [] })
  assert.equal(u.answer, 'not-yet')
  assert.equal(computeMoneyTab({ period: 'week', today: TODAY, openPlay: none, viaLink: none, capacity: {}, monthlyCosts: null, bookings: [] }).answer, 'set-costs')
})
console.log(`${pass} money-tab checks passed`)
