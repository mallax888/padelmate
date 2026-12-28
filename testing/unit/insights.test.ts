// Unit checks for the monthly owner report, the pricing suggestions and price tests (lib/insights.ts).
// Run: npx -y tsx@4.19.2 testing/unit/insights.test.ts
import assert from 'node:assert/strict'
import { addDays, applyTestChange, buildMonthlyReport, buildSuggestions, daysLabel, driftingPlayers, firstClues, testChangePerHour, testCovers, testProgress, type InBooking, type InCourt, type PriceTest } from '@/lib/insights'
import { basePricePerHour } from '@/lib/pricing'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }

const courts: InCourt[] = [1, 2, 3, 4].map(n => ({ id: `c${n}`, name: `Court ${n}`, type: n === 4 ? 'Outdoor' : 'Glass-backed', price_per_hour: 70, price_per_hour_peak: 80 }))
const week = { mon: { open: '07:00', close: '22:00' }, tue: { open: '07:00', close: '22:00' }, wed: { open: '07:00', close: '22:00' }, thu: { open: '07:00', close: '22:00' }, fri: { open: '07:00', close: '22:00' }, sat: { open: '08:00', close: '20:00' }, sun: { open: '08:00', close: '20:00' } }
let n = 0
const bk = (court: string, date: string, from: string, to: string, price = 70, user: string | null = 'u1', extra: Partial<InBooking> = {}): InBooking =>
  ({ id: `b${++n}`, court_id: court, date, start_time: from, end_time: to, status: 'confirmed', price_nzd: price, user_id: user, ...extra })
const test = (t: Partial<PriceTest>): PriceTest => ({ id: 't', venue_slug: 'x', kind: 'quiet', title: 'x', court_id: null, days: null, start_time: null, end_time: null, change_per_hour: -10, status: 'trying', starts_on: '2026-11-02', ends_on: '2026-11-29', ...t })

check('a price test covers only its days, hours, court and dates', () => {
  const t = test({ days: [1, 2, 3, 4, 5], start_time: '11:00', end_time: '15:00' })
  assert.equal(testCovers(t, 'c1', '2026-11-03', 11 * 60), true)   // Tuesday 11 am
  assert.equal(testCovers(t, 'c1', '2026-11-03', 15 * 60), false)  // 3 pm is the end
  assert.equal(testCovers(t, 'c1', '2026-11-07', 12 * 60), false)  // Saturday
  assert.equal(testCovers(t, 'c1', '2026-12-01', 12 * 60), false)  // after the four weeks
  assert.equal(testCovers(test({ court_id: 'c4' }), 'c1', '2026-11-03', 600), false)
  assert.equal(testCovers(test({ status: 'kept', ends_on: null }), 'c1', '2027-06-01', 600), true)
})
check('the price with tests: changes add up, never below half', () => {
  const tests = [test({ change_per_hour: -15 }), test({ court_id: 'c4', change_per_hour: -10 })]
  assert.equal(testChangePerHour(tests, 'c4', '2026-11-03', '12:00'), -25)
  assert.equal(testChangePerHour(tests, 'c1', '2026-11-03', '12:00'), -15)
  assert.equal(applyTestChange(70, -15), 55); assert.equal(applyTestChange(20, -15), 10); assert.equal(applyTestChange(70, 0), 70)
  assert.equal(basePricePerHour(courts[0], '2026-11-03', '12:00', tests), 55)
  assert.equal(basePricePerHour(courts[0], '2026-11-03', '12:00'), 70)
})
check('days label', () => { assert.equal(daysLabel([1, 2, 3, 4, 5]), 'Weekdays'); assert.equal(daysLabel([6]), 'Saturdays'); assert.equal(daysLabel(null), 'Every day') })

check('monthly report: takings, change, won back and courts', () => {
  const rows: InBooking[] = [
    bk('c1', '2026-11-03', '18:00', '19:00', 80), bk('c2', '2026-11-04', '18:00', '19:30', 120, 'u2', { offer_id: 'o1' }),
    bk('c3', '2026-11-05', '09:00', '10:00', 70, 'u3', { created_at: '2026-11-04T10:00:00Z' }),
    bk('c1', '2026-10-10', '18:00', '19:00', 100), bk('c1', '2026-11-06', '18:00', '19:00', 80, 'u1', { status: 'cancelled' }),
  ]
  const waits = [{ user_id: 'u3', date: '2026-11-05', start_time: '09:00', duration_minutes: 60, status: 'notified', notified_at: '2026-11-04T09:00:00Z' }]
  const splits = [{ booking_id: rows[0].id!, user_id: 'u9', amount_nzd: 20, status: 'paid', reminder_count: 1 }]
  const r = buildMonthlyReport({ month: '2026-11', courts, bookings: rows, splits, waits, week, earlierPlayers: new Set(['u1']), prevEarlierPlayers: new Set() })
  assert.equal(r.label, 'November'); assert.equal(r.prevLabel, 'October')
  assert.equal(r.takings, 270); assert.equal(r.prevTakings, 100); assert.equal(r.diff, 170); assert.equal(r.diffPct, 170)
  assert.deepEqual(r.wonBack, { total: 210, offers: 120, waitlist: 70, chased: 20 })
  assert.equal(r.players.played, 4); assert.equal(r.players.fresh, 3)
  assert.equal(r.courts.find(c => c.id === 'c4')!.pct, 0)
  assert.match(r.courtNote ?? '', /^Court 4 \(outdoor\) earned 100% less/)
  assert.ok(r.onTable.emptyHours > 0 && r.onTable.amount > 0)
  assert.equal(r.heat.cells.length, 3); assert.equal(r.heat.cells[0].length, 7)
})

// Eight weeks: weekday middays nearly empty, Saturday mornings full, Court 4 rarely used.
function eightWeeks(today: string): InBooking[] {
  const out: InBooking[] = []
  for (let i = 1; i <= 56; i++) {
    const d = addDays(today, -i), dow = new Date(d + 'T12:00:00Z').getUTCDay()
    if (dow === 6) for (const c of ['c1', 'c2', 'c3', 'c4']) for (const h of ['08', '09', '10', '11']) out.push(bk(c, d, `${h}:00`, `${String(+h + 1).padStart(2, '0')}:00`, 80, `p${i % 9}`))
    if (dow >= 1 && dow <= 5) for (const c of ['c1', 'c2', 'c3']) for (const h of ['07', '08', '17', '18', '19', '20']) out.push(bk(c, d, `${h}:00`, `${String(+h + 1).padStart(2, '0')}:00`, 70, `p${(i + +h) % 12}`))
  }
  return out
}

check('suggestions: quiet time cheaper, full time dearer, the weak court, drifting players', () => {
  const today = '2026-12-01'
  const rows = eightWeeks(today)
  // Five people who played two months ago and not since.
  for (const u of ['d1', 'd2', 'd3', 'd4', 'd5']) rows.push(bk('c1', addDays(today, -50), '13:00', '14:00', 70, u))
  const waits = [{ user_id: 'w1', date: addDays(today, -3), start_time: '09:00', duration_minutes: 60, status: 'waiting', notified_at: null }]
  const s = buildSuggestions({ courts, bookings: rows, splits: [], waits, week, today, tests: [], snoozed: new Set() })
  const quiet = s.find(x => x.kind === 'quiet')!, full = s.find(x => x.kind === 'full')!, court = s.find(x => x.kind === 'court')!, players = s.find(x => x.kind === 'players')!
  assert.match(quiet.title, /^Weekdays .*: \$70 → \$55$/); assert.ok(quiet.likely! > quiet.now!); assert.equal(quiet.test!.change_per_hour, -15)
  assert.match(full.title, /^Saturdays 8 am – 12 pm: \$80 → \$90$/); assert.match(full.body, /1 person was on the waitlist/)
  assert.match(court.title, /^Court 4 \(outdoor\): \$10 off/)
  assert.ok(players.players! >= 5)
  assert.equal(buildSuggestions({ courts, bookings: rows, splits: [], waits, week, today, tests: [], snoozed: new Set(), quietPlayers: 17 }).find(x => x.kind === 'players')!.title, "17 players haven't played in 30 days")
  assert.equal(s.filter(x => x.biggest).length, 1)
  // Not now hides one; a running test of the same kind hides it too.
  const s2 = buildSuggestions({ courts, bookings: rows, splits: [], waits, week, today, tests: [test({ kind: 'full', starts_on: today, ends_on: addDays(today, 27) })], snoozed: new Set([quiet.key]) })
  assert.ok(!s2.some(x => x.kind === 'quiet') && !s2.some(x => x.kind === 'full'))
})

check('no price ideas without enough booking history', () => {
  const today = '2026-12-01'
  const few = eightWeeks(today).slice(0, 30)
  const s = buildSuggestions({ courts, bookings: few, splits: [], waits: [], week, today, tests: [], snoozed: new Set() })
  assert.ok(!s.some(x => x.kind === 'quiet' || x.kind === 'full' || x.kind === 'court'))
  const young = eightWeeks(today).filter(b => b.date >= addDays(today, -20))
  assert.ok(!buildSuggestions({ courts, bookings: young, splits: [], waits: [], week, today, tests: [], snoozed: new Set() }).some(x => x.kind === 'quiet'))
})

check('drifting players: played before the last 30 days, not since', () => {
  const rows = [bk('c1', '2026-10-01', '10:00', '11:00', 70, 'a'), bk('c1', '2026-10-01', '10:00', '11:00', 70, 'b'), bk('c1', '2026-11-20', '10:00', '11:00', 70, 'b')]
  assert.deepEqual(driftingPlayers(rows, [], '2026-11-30'), ['a'])
})

check('test progress: week, fill before and now, takings against the four weeks before', () => {
  const t = test({ days: [2], start_time: '12:00', end_time: '14:00', starts_on: '2026-11-17', ends_on: '2026-12-14' })
  const rows = [bk('c1', '2026-11-10', '12:00', '13:00', 70), bk('c1', '2026-11-17', '12:00', '14:00', 110), bk('c2', '2026-11-24', '12:00', '13:00', 55)]
  const p = testProgress(t, { courts, bookings: rows, week, today: '2026-11-26' })
  assert.equal(p.state, 'trying'); assert.equal(p.week, 2)
  assert.equal(p.fillBefore, 3); assert.equal(p.fillNow, 19)
  assert.equal(p.gain, Math.round(165 - 70 / 28 * 9))
  assert.equal(testProgress({ ...t, status: 'kept', ends_on: null }, { courts, bookings: rows, week, today: '2026-11-26' }).state, 'kept')
  assert.equal(testProgress(t, { courts, bookings: rows, week, today: '2026-12-20' }).state, 'finished')
})

// First clues: Thursday 26 November 2026 is "today"; the club is open 7 am to 10 pm on weekdays with four courts.
const clue = (c: ReturnType<typeof firstClues>, key: string) => c.list.find(x => x.key === key)?.text
const share = (booking: InBooking, user: string, status = 'paid') => ({ booking_id: booking.id!, user_id: user, amount_nzd: 20, status })
check('first clues: busiest, empty and least-used, from paid past games only', () => {
  const rows = [bk('c1', '2026-11-23', '18:00', '19:00'), bk('c2', '2026-11-24', '19:00', '20:00', 70, 'u2'), bk('c3', '2026-11-25', '20:00', '21:00', 70, 'u3'), bk('c1', '2026-11-21', '09:00', '10:00', 70, 'u4'),
    bk('c4', '2026-11-24', '12:00', '13:00', 70, 'u9', { status: 'cancelled' }), bk('c4', '2026-11-26', '12:00', '13:00', 70, 'u9'), bk('c4', '2026-09-01', '18:00', '19:00', 70, 'u9')]
  const c = firstClues({ courts, bookings: rows, splits: [], week, today: '2026-11-26' })
  assert.equal(c.games, 4); assert.equal(c.left, 36); assert.equal(c.fourWeeks, true)
  assert.equal(clue(c, 'busy'), 'Weekdays 6\u20139 pm \u00b7 3 of your 4 games')
  assert.equal(clue(c, 'empty'), 'Weekdays 7 am \u2013 6 pm \u00b7 220 free court hours a week') // 11 hours x 5 days x 4 courts
  assert.equal(clue(c, 'court'), 'Court 4 \u00b7 no games yet')
  assert.equal(clue(c, 'back'), 'None of your 4 players has been back yet')
})
check('first clues: an old weekday game still means someone has played then', () => {
  const c = firstClues({ courts, bookings: [bk('c1', '2026-11-23', '18:00', '19:00'), bk('c1', '2026-08-04', '12:00', '13:00')], splits: [], week, today: '2026-11-26' })
  assert.equal(clue(c, 'empty'), 'Weekdays 7 am \u2013 12 pm \u00b7 100 free court hours a week')
})
check('first clues: played again counts friends who shared, never a cancelled share', () => {
  const x = bk('c1', '2026-11-23', '18:00', '19:00'), y = bk('c2', '2026-11-24', '18:00', '19:00')
  assert.equal(clue(firstClues({ courts, bookings: [x, y], splits: [share(x, 'u2'), share(y, 'u2'), share(x, 'u3'), share(y, 'u3', 'cancelled')], week, today: '2026-11-26' }), 'back'), '2 of your 3 players have played again')
  assert.equal(clue(firstClues({ courts, bookings: [x, y], splits: [share(x, 'u2'), share(y, 'u2')], week, today: '2026-11-26' }), 'back'), 'Both your players have played again')
})
check('first clues: no games says nothing, one game does not call anything busy, and 40 quick games still wait four weeks', () => {
  assert.deepEqual(firstClues({ courts, bookings: [], splits: [], week, today: '2026-11-26' }), { games: 0, need: 40, left: 40, fourWeeks: false, list: [] })
  const one = firstClues({ courts, bookings: [bk('c1', '2026-11-23', '18:00', '19:00')], splits: [], week, today: '2026-11-26' })
  assert.equal(clue(one, 'busy'), undefined); assert.equal(clue(one, 'back'), undefined); assert.equal(clue(one, 'court'), undefined)
  const many = firstClues({ courts, bookings: Array.from({ length: 41 }, () => bk('c1', '2026-11-23', '18:00', '19:00')), splits: [], week, today: '2026-11-26' })
  assert.equal(many.left, 0); assert.equal(many.fourWeeks, false)
})

console.log(`\n${pass} passed, 0 failed`)
