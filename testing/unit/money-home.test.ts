// "Is my club making money?" sums (lib/money-home.ts): money in, running costs counted to today, the answer, and
// the comparison with the same point last month.
// Run: npx -y tsx@4.19.2 testing/unit/money-home.test.ts
import assert from 'node:assert/strict'
import { computeMoneyHome, type MoneyBooking } from '@/lib/money-home'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const b = (date: string, price: number, extra: Partial<MoneyBooking> = {}): MoneyBooking => ({ date, status: 'confirmed', price_nzd: price, ...extra })

check('money in: courts, lessons and gift cards, this month only, cancelled not counted', () => {
  const r = computeMoneyHome({ today: '2026-12-10', monthlyCosts: null, gifts: [{ paid_at: '2026-12-02T03:00:00Z', amount_cents: 5000 }, { paid_at: '2026-11-30T03:00:00Z', amount_cents: 9900 }],
    bookings: [b('2026-12-01', 80), b('2026-12-05', 90, { coach_id: 'c' }), b('2026-12-06', 80, { status: 'cancelled' }), b('2026-12-11', 80), b('2026-11-20', 60)] })
  assert.deepEqual(r.money, { courts: 80, lessons: 90, gifts: 50, total: 220 })
  assert.equal(r.answer, 'set-costs'); assert.equal(r.left, null)
})
check('a booking paid partly with a gift card counts only the cash part (the card was counted when sold)', () => {
  const r = computeMoneyHome({ today: '2026-12-10', monthlyCosts: null, gifts: [], bookings: [b('2026-12-03', 80, { gift_cents: 3000 })] })
  assert.equal(r.money.courts, 50)
})
check('costs are counted up to today; yes when in is ahead', () => {
  const r = computeMoneyHome({ today: '2026-12-10', monthlyCosts: 3100, gifts: [], bookings: [b('2026-12-02', 1500)] })
  assert.equal(r.costsSoFar, 1000); assert.equal(r.left, 500); assert.equal(r.answer, 'yes'); assert.equal(r.perDayToCover, null)
})
check('not yet: says what each remaining day needs to cover the month', () => {
  const r = computeMoneyHome({ today: '2026-12-10', monthlyCosts: 3100, gifts: [], bookings: [b('2026-12-02', 900)] })
  assert.equal(r.answer, 'not-yet'); assert.equal(r.left, -100); assert.equal(r.perDayToCover, 104.76) // (3100 − 900) over the 21 days left
})
check('compared with the same day last month', () => {
  const r = computeMoneyHome({ today: '2026-12-10', monthlyCosts: 3000, gifts: [], bookings: [b('2026-12-02', 1500), b('2026-11-05', 1200), b('2026-11-25', 999)] })
  assert.equal(r.prev!.label, 'November'); assert.equal(r.prev!.total, 1200)
  assert.equal(r.prev!.left, 200); assert.equal(r.diff, r.left! - 200)
})
console.log(`${pass} money-home checks passed`)
