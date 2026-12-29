import assert from 'node:assert/strict'
import { forManager, computeNumbers, spansFor, spread, numbersCsv, type NumbersInput, type NBooking } from '../../lib/numbers'

// Periods: this month so far against the same days last month; full months otherwise
assert.deepEqual(spansFor('month', '2027-02-15').now, { from: '2027-02-01', to: '2027-02-15', days: 15, label: 'February 2027' })
assert.deepEqual(spansFor('month', '2027-02-15').before, { from: '2027-01-01', to: '2027-01-15', days: 15, label: 'Jan' })
assert.deepEqual(spansFor('month', '2027-03-31').before?.to, '2027-02-28', 'a short month stops at its end')
assert.deepEqual([spansFor('last', '2027-02-15').now.from, spansFor('last', '2027-02-15').now.to], ['2027-01-01', '2027-01-31'])
assert.deepEqual([spansFor('3m', '2027-02-15').now.from, spansFor('3m', '2027-02-15').now.to, spansFor('3m', '2027-02-15').before?.from], ['2026-11-01', '2027-01-31', '2026-08-01'])
assert.equal(spansFor('12m', '2027-02-15').before, null)
assert.equal(Math.round(spread(() => 310, { from: '2027-01-30', to: '2027-02-02', days: 4, label: '' }) * 100) / 100, Math.round((310 * 2 / 31 + 310 * 2 / 28) * 100) / 100, 'each month by its own length')

const week = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, { open: '07:00', close: '22:00' }])) as any
const B = (o: Partial<NBooking>): NBooking => ({ id: Math.random().toString(36).slice(2), court_id: 'A', date: '2027-02-03', start_time: '18:00', end_time: '19:30', status: 'confirmed', price_nzd: 70, refund_cents: 0, coach_id: null, user_id: null, ...o })
const b1 = B({ id: 'b1', user_id: 'u1' })
const input: NumbersInput = {
  today: '2027-02-15', period: 'month', courts: [{ id: 'A', name: 'Court 1' }, { id: 'B', name: 'Court 2' }], week,
  bookings: [
    b1,
    B({ id: 'b2', court_id: 'B', date: '2027-02-08', start_time: '09:00', end_time: '10:00', price_nzd: 50, coach_id: 'coach', user_id: 'u3' }),
    B({ id: 'b3', date: '2027-02-12', start_time: '07:00', end_time: '08:00', price_nzd: 70, refund_cents: 1000, user_id: 'u1' }),
    B({ id: 'b4', date: '2027-02-13', status: 'cancelled', user_id: 'u9' }),
    B({ id: 'b5', date: '2026-12-10', user_id: 'u3', price_nzd: 80 }),
    B({ id: 'b6', date: '2027-01-10', user_id: 'u4', price_nzd: 100 }),
  ],
  splits: [{ booking_id: 'b1', user_id: 'u2' }],
  memberIncomeMonthly: 300, entries: [{ date: '2027-02-05', amount: 40 }], hire: [{ date: '2027-02-03', amount: 12 }],
  monthlyCosts: 2800, fees: { '2027-02': 20 }, budget: { '2027-02': 560 }, members: { active: 9, cancelled: 1 },
}
const n = computeNumbers(input)
// Money: courts (70 + 60 after a $10 refund), coaching 50, memberships spread over 15 of 28 days, entries 40, hire 12
assert.equal(n.revenue.total, 392.71)
assert.deepEqual(n.revenue.streams.map(s => [s.key, s.amount]), [['memberships', 160.71], ['courts', 130], ['coaching', 50], ['events', 40], ['hire', 12]])
assert.equal(n.revenue.before, 245.16); assert.equal(n.revenue.change, 60)
assert.equal(n.revenue.budget, 300); assert.equal(n.revenue.vsBudget, 31, 'against the budget for the days so far')
// How full: 210 minutes of 27,000 (1%); Wednesdays at 6pm 60 of 240 minutes, 7pm 30 of 240
assert.equal(n.occupancy.openHours, 450); assert.equal(n.occupancy.pct, 1)
const h18 = n.occupancy.hours.indexOf(18), h19 = n.occupancy.hours.indexOf(19)
assert.equal(n.occupancy.heat[2][h18], 25); assert.equal(n.occupancy.heat[2][h19], 13); assert.equal(n.occupancy.heat[0][h18], 0)
assert.deepEqual(n.occupancy.hours, [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21])
assert.ok(n.occupancy.peak! >= 0 && n.occupancy.perCourt.length === 2)
assert.equal(n.perHour.value, 0.4, 'court and coaching money ÷ court hours open')
// Players: u1 twice, u2 (a share) and u3 once; u3 played back in December so isn't new
assert.equal(n.players.active, 3); assert.equal(n.players.fresh, 2); assert.equal(n.comeBack.pct, 33)
// Profit and the rest
assert.equal(n.profit.costs, 1500); assert.equal(n.profit.fees, 20); assert.equal(n.profit.value, -1127.29)
assert.equal(n.cancellations, 25, '1 cancelled of 4'); assert.equal(n.memberChurn, 10)
// Do new players stick: December's (u3) came back in February, January's (u4) didn't
assert.deepEqual(n.cohorts.map(c => [c.label, c.players, c.kept]), [['Nov', 0, [null, null, null]], ['Dec', 1, [0, 100, null]], ['Jan', 1, [0, null, null]], ['Feb', 2, [null, null, null]]])
// Busiest and quietest weekday stretch
// (Friday 7am and Monday 9am are booked, so 7–10am is the busiest weekday stretch here)
assert.deepEqual(n.busiest, { label: 'Weekdays 7–10am', pct: 3 }); assert.deepEqual(n.quietest, { label: 'Weekdays 10am–1pm', pct: 0 })
// Six months against budget, this month so far
assert.deepEqual(n.series.map(s => s.label), ['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb']); assert.equal(n.series[5].budget, 300); assert.equal(n.series[3].actual, 80 + 300)
// Lines for the email: the best is being ahead of budget
assert.match(n.highlight.best, /31% ahead of budget/); assert.ok(n.highlight.worst.length > 0)
// No budget for a month in the period: no budget comparison (never a wrong one)
assert.equal(computeNumbers({ ...input, budget: {} }).revenue.vsBudget, null)
assert.equal(computeNumbers({ ...input, monthlyCosts: null }).profit.value, null, 'no running costs: no profit figure')
// The spreadsheet
const csv = numbersCsv(n, 'Club "A"')
assert.match(csv, /"Club","Club ""A"""/); assert.match(csv, /"Revenue per available court hour","0.4"/); assert.match(csv, /"Coaching","50"/)
console.log('numbers: all good')

// The monthly investor email: six numbers, best and worst, one thing to try, and a link to Numbers
import('../../lib/monthly-report-email').then(({ monthlyReportEmail }) => {
  const r: any = { label: 'February 2027', takings: 300, diff: 0, diffPct: null, prevLabel: 'January', wonBack: { total: 0, offers: 0, waitlist: 0, chased: 0 }, onTable: { amount: 0 }, courts: [], players: { played: 3, fresh: 2, drifting: 0 } }
  const mail = monthlyReportEmail(r, [{ title: 'A 2–5pm happy hour', sub: 'About +$2,100 a month' }], { name: 'Sam', venueName: 'Pacific Padel', sign: '$', reportUrl: 'https://x/report', suggestionsUrl: 'https://x/ideas', nextMonthLabel: 'March', numbers: n, numbersUrl: 'https://x/numbers' })
  for (const word of ['Revenue', 'Courts full', 'Per court hour', 'Active players', 'Come back', 'Profit', 'Best:', 'Worst:', 'Try next:', 'A 2–5pm happy hour', 'https://x/numbers', 'See all the numbers']) assert.ok(mail.html.includes(word), word)
  assert.match(mail.html, /31% over budget/)
  assert.equal(mail.subject, 'February 2027 at Pacific Padel: $393')
  assert.ok(!monthlyReportEmail(r, [], { name: 'Sam', venueName: 'P', sign: '$', reportUrl: 'u', suggestionsUrl: 's', nextMonthLabel: 'M' }).html.includes('Best:'), 'without numbers: just the takings')
  // A manager's copy: the same revenue, nothing of the investor's, in the figures or the download
const full = computeNumbers(input), mgr = forManager(full)
assert.equal(mgr.revenue.total, full.revenue.total); assert.equal(mgr.profit, null); assert.equal(mgr.payback, null)
assert.ok(/"Profit"/.test(numbersCsv(full, 'X')) && /"Running costs"/.test(numbersCsv(full, 'X')))
assert.ok(!/Profit|Running costs|Fees|Margin|Set-up|Paid back|Return/.test(numbersCsv(mgr, 'X')), numbersCsv(mgr, 'X'))
console.log('monthly investor email: all good')
})
