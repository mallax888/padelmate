// "Book your usual" never offers a slot the player already has.
import assert from 'node:assert/strict'
import { usualDay, type HomeBooking, type Usual } from '../../lib/home-rules'
const now = Date.parse('2026-12-29T04:20:00Z') // Tue 29 Dec, 5:20 pm in Auckland
const u: Usual = { weekday: 5, weekdayName: 'Friday', startTime: '10:00', venueSlug: 'auckland-takapuna', courtName: 'Court 2', durationMin: 90, price: 105, times: 9 }
const g = (date: string, start = '10:00', o: Partial<HomeBooking> = {}): HomeBooking => ({ id: date + start, date, start_time: start, duration_minutes: 90, status: 'confirmed', price_nzd: 105, ...o })
assert.equal(usualDay(u, [], now), '2027-01-01', 'nothing booked: this Friday')
assert.equal(usualDay(u, [g('2027-01-01')], now), '2027-01-08', 'this Friday is booked: the next one')
assert.equal(usualDay(u, [g('2027-01-01', '11:00')], now), '2027-01-08', 'on court at 11: 10 to 11:30 would clash')
assert.equal(usualDay(u, [g('2027-01-01', '11:30')], now), '2027-01-01', 'straight after is fine')
assert.equal(usualDay(u, [g('2027-01-01', '10:00', { status: 'cancelled' })], now), '2027-01-01', 'cancelled games leave the slot free')
assert.equal(usualDay(u, [g('2027-01-01', '10:00', { regular_id: 'r' })], now), null, 'a weekly game looks after it')
assert.equal(usualDay(u, ['01', '08', '15', '22'].map(d => g(`2027-01-${d}`)), now), null, 'every Friday they can book is taken')
console.log('usual day: all passed')
