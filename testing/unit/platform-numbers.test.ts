import assert from 'node:assert/strict'
import { platformNumbers, platformCsv, monthsFor, addMonths, changePct, type PPayment, type PGame, type PClub } from '../../lib/platform-numbers'

// 15 Feb 2027, 10am in New Zealand
const NOW = Date.parse('2027-02-14T21:00:00Z')
assert.deepEqual(monthsFor('month', NOW), { months: ['2027-02'], prev: ['2027-01'] })
assert.deepEqual(monthsFor('last', NOW), { months: ['2027-01'], prev: ['2026-12'] })
assert.equal(monthsFor('12m', NOW).months.length, 12)
assert.equal(monthsFor('12m', NOW).months[0], '2026-03')
assert.equal(addMonths('2027-01', -1), '2026-12')
assert.equal(changePct(140, 100), 40)
assert.equal(changePct(5, 0), null)

const P = (venueSlug: string, createdAt: string, paid: number, fee: number): PPayment => ({ venueSlug, createdAt, paidCents: paid, feeCents: fee })
const clubs: PClub[] = [{ slug: 'a', name: 'Alpha', state: 'live' }, { slug: 'b', name: 'Bravo', state: 'live' }, { slug: 'c', name: 'Charlie', state: 'soon' }, { slug: 'd', name: 'Delta', state: 'off' }]
const payments: PPayment[] = [
  P('a', '2027-02-03T01:00:00Z', 8000, 240), P('a', '2027-02-10T01:00:00Z', 4000, 120), P('b', '2027-02-12T01:00:00Z', 6000, 180),
  // 31 Jan 11pm UTC is 1 Feb in New Zealand: it belongs to February
  P('b', '2027-01-31T23:00:00Z', 2000, 60),
  // January: early (counts against "Feb so far") and late (only in the full month)
  P('a', '2027-01-05T01:00:00Z', 5000, 150), P('a', '2027-01-25T01:00:00Z', 9000, 270),
]
const games: PGame[] = [
  { venueSlug: 'a', date: '2027-02-03', players: ['u1', 'u2'] }, { venueSlug: 'a', date: '2027-02-10', players: ['u1', 'u3'] }, { venueSlug: 'b', date: '2027-02-12', players: ['u4'] },
  { venueSlug: 'a', date: '2027-01-05', players: ['u1', 'u5'] }, { venueSlug: 'a', date: '2027-01-25', players: ['u2', 'u6'] },
]
const m = platformNumbers({ payments, games, clubs }, 'month', NOW)
assert.equal(m.label, 'February 2027')
assert.equal(m.earnedCents, 240 + 120 + 180 + 60, 'February fees, in New Zealand time')
assert.equal(m.paidCents, 20000)
assert.equal(m.payments, 4)
assert.equal(m.avgPaymentCents, 5000)
assert.equal(m.earnedPrev, 150, 'compared with the same days of January only')
assert.equal(m.yearlyCents, Math.round((600 / 15) * 28 * 12), 'February so far, stretched to the month, times 12')
assert.deepEqual(m.clubs, { live: 2, soon: 1 })
assert.equal(m.players, 4)
assert.equal(m.playersPrev, 2, 'January players on 1–15 Jan')
assert.equal(m.games, 3); assert.equal(m.gamesPrev, 1)
assert.equal(m.comeBackPct, 50, 'of all January players (u1,u2,u5,u6), u1 and u2 played again in February')
assert.deepEqual(m.byClub.map(r => [r.name, r.paidCents, r.feeCents, r.players, r.games]), [['Alpha', 12000, 360, 3, 2], ['Bravo', 8000, 240, 1, 1], ['Charlie', 0, 0, 0, 0]], 'off clubs with nothing are left out')
assert.equal(m.series.length, 6); assert.equal(m.series[5].month, '2027-02'); assert.equal(m.series[4].earnedCents, 420)

const l = platformNumbers({ payments, games, clubs }, 'last', NOW)
assert.equal(l.label, 'January 2027'); assert.equal(l.earnedCents, 420); assert.equal(l.yearlyCents, 420 * 12); assert.equal(l.earnedPrev, 0)
const y = platformNumbers({ payments, games, clubs }, '12m', NOW)
assert.equal(y.earnedCents, 1020); assert.equal(y.yearlyCents, null); assert.equal(y.earnedPrev, null); assert.equal(y.compareLabel, null)

const empty = platformNumbers({ payments: [], games: [], clubs: [] }, 'month', NOW)
assert.equal(empty.avgPaymentCents, null); assert.equal(empty.comeBackPct, null); assert.equal(empty.earnedCents, 0)

const csv = platformCsv(m)
assert.ok(csv.includes('PadelTech earned,6.00'))
assert.ok(csv.includes('Alpha,live,120.00,3.60,3,2'))
console.log('platform numbers: all good')
