import assert from 'node:assert/strict'
import { calculate, peakShareFor, DAYS_PER_MONTH } from '../../lib/club-calculator'

// Peak share: open 15h a day → 5×4 + 2×15 = 50 of 105 hours
assert.equal(Math.round(peakShareFor(15) * 1000) / 1000, Math.round(50 / 105 * 1000) / 1000)
// Open only 4h a day: every weekday hour is an evening hour in this model → 5×4 + 2×4 = 28 of 28... capped at all peak
assert.equal(peakShareFor(6), (5 * 4 + 2 * 6) / 42)

const r = calculate({ courts: 4, offPeak: 60, peak: 80, hoursPerDay: 15, busyPct: 35, extraPct: 10 })
assert.equal(r.courtHours, Math.round(4 * 15 * DAYS_PER_MONTH))
const avg = (50 / 105) * 80 + (55 / 105) * 60
assert.equal(r.avgPrice, Math.round(avg * 100) / 100)
assert.equal(r.nowPct, 35); assert.equal(r.withPct, 45)
assert.equal(r.takeNow, Math.round(r.courtHours * avg * 0.35))
assert.equal(r.takeWith, Math.round(r.courtHours * avg * 0.45))
assert.equal(r.fee, Math.round(r.courtHours * avg * 0.45 * 0.03), "PadelTech's 3% on what's paid through the app")
assert.equal(r.keep, Math.round(r.courtHours * avg * 0.45 * 0.97))
assert.ok(Math.abs(r.extraAfterFee - (r.keep - r.takeNow)) <= 1)
assert.ok(Math.abs(r.extraYear - r.extraAfterFee * 12) <= 12)
assert.ok(r.extraAfterFee > 0, 'filling 10% more beats the 3% fee')

// No extra bookings: the club pays the fee and is a little behind, and the calculator says so
const flat = calculate({ courts: 4, offPeak: 60, peak: 80, hoursPerDay: 15, busyPct: 35, extraPct: 0 })
assert.ok(flat.extraAfterFee < 0)
assert.equal(flat.extraAfterFee, -flat.fee)
// Never more than full
assert.equal(calculate({ courts: 2, offPeak: 50, peak: 50, hoursPerDay: 12, busyPct: 95, extraPct: 30 }).withPct, 100)
// Silly input is kept in range
const odd = calculate({ courts: 0, offPeak: -5, peak: 9999, hoursPerDay: 40, busyPct: 200, extraPct: -3 })
assert.deepEqual([odd.courtHours > 0, odd.withPct <= 100, odd.nowPct <= 95], [true, true, true])
console.log('club calculator: all good')
