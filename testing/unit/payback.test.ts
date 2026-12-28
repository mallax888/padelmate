import assert from 'node:assert/strict'
import { computeNumbers, numbersCsv, paybackFor, type NumbersInput, type NBooking } from '../../lib/numbers'
import { monthlyReportEmail } from '../../lib/monthly-report-email'

// Paying back the club: profit since the club joined (revenue less running costs and fees), plus profit from before,
// against what it cost to set up; when it's all back at the last three full months' average; the return a year.
const week = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, { open: '07:00', close: '22:00' }])) as any
const B = (id: string, date: string, price: number): NBooking => ({ id, court_id: 'A', date, start_time: '18:00', end_time: '19:00', status: 'confirmed', price_nzd: price, refund_cents: 0, coach_id: null, user_id: 'u1' })
const base: NumbersInput = {
  today: '2027-04-15', period: 'month', courts: [{ id: 'A', name: 'Court 1' }], week,
  bookings: [B('j', '2027-01-10', 10000), B('f', '2027-02-10', 10000), B('m', '2027-03-10', 10000), B('a', '2027-04-10', 5000), { ...B('x', '2027-03-11', 9999), status: 'cancelled' }],
  splits: [], memberIncomeMonthly: 0, entries: [], hire: [],
  monthlyCosts: 3000, fees: { '2027-01': 300, '2027-02': 300, '2027-03': 300, '2027-04': 150 }, budget: {}, members: { active: 0, cancelled: 0 },
  setup: { cost: 100000, before: 1000 },
}
// Jan–Mar: 10,000 − 3,000 − 300 = 6,700 each. April so far: 5,000 − 3,000 × 15/30 − 150 = 3,350. Plus 1,000 before.
const p = paybackFor(base)!
assert.equal(p.ready, true)
assert.equal(p.back, 24450)
assert.equal(p.pct, 24)
assert.equal(p.monthly, 6700, 'the last three full months, not the month so far')
assert.equal(p.monthsLeft, 12, '75,550 left at 6,700 a month')
assert.equal(p.by, 'April 2028')
assert.equal(p.yearly, 80, '6,700 × 12 on 100,000')
assert.equal(p.since, 'January 2027')

assert.equal(paybackFor({ ...base, setup: null }), null, 'no set-up cost: no card')
assert.equal(paybackFor({ ...base, setup: { cost: 0, before: 0 } }), null)
const noCosts = paybackFor({ ...base, monthlyCosts: null })!
assert.equal(noCosts.ready, false, 'no running costs: no profit to count')
assert.equal(noCosts.back, 1000)

const done = paybackFor({ ...base, setup: { cost: 20000, before: 0 } })!
assert.equal(done.monthsLeft, 0); assert.equal(done.by, null); assert.equal(done.pct, 117)

const losing = paybackFor({ ...base, monthlyCosts: 20000 })!
assert.equal(losing.monthsLeft, null, 'a loss never pays it back'); assert.equal(losing.pct, 0, 'never below 0%')
assert.ok(losing.yearly! < 0)

const early = paybackFor({ ...base, bookings: [B('a', '2027-04-10', 5000)] })!
assert.equal(early.monthly, null, 'no full month yet'); assert.equal(early.monthsLeft, null); assert.equal(early.since, 'April 2027')

// On Numbers, in the Download, and in the investor email
const n = computeNumbers(base)
assert.equal(n.payback?.pct, 24)
const csv = numbersCsv(n, 'Pacific Padel')
assert.match(csv, /"Set-up cost","100000"/); assert.match(csv, /"All paid back by","April 2028"/); assert.match(csv, /"Return a year %","80"/)
assert.ok(!numbersCsv(computeNumbers({ ...base, setup: null }), 'P').includes('Set-up cost'))
const r: any = { label: 'March 2027', takings: 10000, games: 1, prevTakings: 0, prevGames: 0, occupancy: 1, peakPct: 1, offPeakPct: 1, newPlayers: 0, topCourt: null, quietSlot: null, bestDay: null }
const mail = monthlyReportEmail(r, [], { name: 'Sam', venueName: 'Pacific Padel', sign: '$', reportUrl: 'u', suggestionsUrl: 's', nextMonthLabel: 'April', numbers: n })
assert.match(mail.html, /Paying back the club/); assert.match(mail.html, /all back by <b>April 2028<\/b>/); assert.match(mail.html, /<b>80%<\/b> return a year/)
assert.ok(!monthlyReportEmail(r, [], { name: 'Sam', venueName: 'P', sign: '$', reportUrl: 'u', suggestionsUrl: 's', nextMonthLabel: 'M', numbers: computeNumbers({ ...base, setup: null }) }).html.includes('Paying back'))
console.log('payback: all good')
