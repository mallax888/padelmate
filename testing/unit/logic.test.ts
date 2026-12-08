import { computeCourtDay } from '../../lib/court-day'
// Unit checks for the pure logic behind the club picker, the public club page and a player's page.
// Run: npx -y tsx@4.19.2 testing/unit/logic.test.ts
import assert from 'node:assert/strict'
import { clubTree, placeOf } from '@/lib/club-tree'
import { courtsLabel, freeStartsToday, openState, priceFrom, shortClock } from '@/lib/club-page'
import { lastResults, usualPattern, winRate } from '@/lib/player-page'
import { shareChips } from '@/lib/home-rules'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }

check('club tree groups by country then city, in order', () => {
  const t = clubTree([{ slug: 'per-padel360', name: 'Padel360' }, { slug: 'auckland-takapuna', name: 'Takapuna' }, { slug: 'auckland-albany', name: 'Albany' }])
  assert.deepEqual(t.map(c => c.name), ['New Zealand', 'Australia'])
  assert.deepEqual(t[0].cities.map(c => c.name), ['Auckland'])
  assert.deepEqual(t[0].cities[0].clubs.map(c => c.slug), ['auckland-albany', 'auckland-takapuna'])
  assert.equal(t[0].count, 2); assert.equal(t[1].count, 1)
})
check('club tree leaves out countries and cities with no clubs', () => {
  const t = clubTree([{ slug: 'wellington', name: 'Padel House' }])
  assert.equal(t.length, 1); assert.deepEqual(t[0].cities.map(c => c.name), ['Wellington'])
})
check('a club with no known city still appears', () => {
  const t = clubTree([{ slug: 'nowhere-club', name: 'Nowhere' }])
  assert.equal(t[0].name, 'Other'); assert.equal(t[0].cities[0].clubs[0].slug, 'nowhere-club')
})
check('placeOf finds country and city', () => {
  const t = clubTree([{ slug: 'per-padel360', name: 'Padel360' }])
  assert.deepEqual(placeOf(t, 'per-padel360'), { country: 'Australia', city: 'Perth' }); assert.equal(placeOf(t, 'x'), null)
})
check('short clock', () => { assert.equal(shortClock('06:00'), '6 am'); assert.equal(shortClock('21:30'), '9:30 pm'); assert.equal(shortClock('12:00'), '12 pm') })
check('open state', () => {
  assert.equal(openState(null, 600).line, 'Closed today')
  assert.equal(openState({ open: '07:00', close: '22:00' }, 300).line, 'Opens at 7 am')
  assert.equal(openState({ open: '07:00', close: '22:00' }, 600).open, true)
  assert.equal(openState({ open: '07:00', close: '22:00' }, 1320).line, 'Closed for today')
})
check('free starts skip busy courts and times already gone', () => {
  const courts = [{ id: 'a', name: 'Court 1' }, { id: 'b', name: 'Court 2' }]
  const free = freeStartsToday({ courts, bookings: [{ court_id: 'a', start_time: '18:00', duration_minutes: 90 }], open: '07:00', close: '22:00', nowMinutes: 17 * 60 + 25 })
  assert.equal(free[0].time, '18:00'); assert.deepEqual(free[0].courts, ['Court 2'])
  assert.ok(free.every(f => f.time > '17:35'))
})
check('courts label', () => { assert.equal(courtsLabel(['Court 1'], 3), 'Court 1'); assert.equal(courtsLabel(['A', 'B'], 2), 'Both courts'); assert.equal(courtsLabel(['A', 'B'], 4), '2 courts') })
check('lowest price', () => { assert.equal(priceFrom([{ id: 'a', name: 'A', price_per_hour: 60 }, { id: 'b', name: 'B', price_per_hour: 48 }]), 48); assert.equal(priceFrom([]), null) })
check('win rate', () => { assert.equal(winRate(3, 1), 75); assert.equal(winRate(0, 0), 0) })
check('last results newest first, skipping unfinished', () => {
  const me = { id: 'me' }, other = { id: 'x' }
  const m = (w: number | null, mine: 1 | 2) => ({ winner_team: w, team1_player1: mine === 1 ? me : other, team2_player1: mine === 2 ? me : other })
  assert.deepEqual(lastResults([m(1, 1), m(null, 1), m(1, 2), m(2, 2)], 'me'), ['W', 'L', 'W'])
})
check('usual pattern needs 3 bookings', () => {
  assert.equal(usualPattern([{ date: '2026-11-30', start_time: '18:00' }], '2026-12-01').when, null)
  const b = ['2026-11-30', '2026-11-23', '2026-11-16'].map(d => ({ date: d, start_time: '18:00', court_name: 'Court 1' }))
  const u = usualPattern(b, '2026-12-01'); assert.equal(u.when, 'Monday evenings'); assert.equal(u.court, 'Court 1')
})
check('Home share chips list names properly: "A, B and C"', () => {
  assert.deepEqual(shareChips({ paid: ['Sam'], waiting: ['Jonesy', 'André', 'Gavin'] }).map(c => c.text), ['Sam paid', "Jonesy, André and Gavin haven't paid yet"])
  assert.equal(shareChips({ paid: [], waiting: ['Jo', 'Al'] })[0].text, "Jo and Al haven't paid yet")
  assert.equal(shareChips({ paid: [], waiting: ['Jo'] })[0].text, "Jo hasn't paid yet")
})
check('court day: "Courts closed" once the last hour has started, not "Sold out" with nothing booked', () => {
  const courts = [{ id: 'c1', name: 'Court 1', price_per_hour: 40 }] as any
  const at = (nowMinutes: number) => computeCourtDay({ courts, bookings: [], date: '2026-12-08', nowMinutes })
  const last = at(0).endHour - 1
  assert.equal(at(last * 60 - 1).finished, false)   // the last hour hasn't started: still bookable
  assert.equal(at(last * 60 + 4).finished, true)    // 4 minutes into the last hour: nothing left to book
  assert.equal(at(last * 60 + 4).openNow, 0)
})
console.log(`${pass} passed, 0 failed`)
