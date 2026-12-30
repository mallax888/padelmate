// Renewing a plan: when Home speaks up, the words for the day, the date promised, and when it says "It saved you".
import assert from 'node:assert/strict'
import { daysUntil, endWord, endingWords, monthOn, onDay, renewalOf } from '../../lib/plan-renewal'
import { planSavings } from '../../lib/plan-savings'
import type { Plan } from '../../lib/plan-rules'

const NZ = 'Pacific/Auckland', at = (s: string) => Date.parse(s), now = at('2026-12-30T17:00:00+13:00')
const plan = (key: string, name: string, price: number, discountPercent: number, active = true) => ({ key, name, price, discountPercent, windowDays: 21, perks: [], active, sort: 0, featured: false }) as unknown as Plan
const casual = plan('casual', 'Casual', 0, 0), club = plan('club', 'Club', 49, 15), pro = plan('pro', 'Pro', 99, 25), all = [casual, club, pro]

// ── Days and words, on the club's own calendar
assert.equal(daysUntil(at('2027-01-02T09:00:00+13:00'), now, NZ), 3); assert.equal(endWord(at('2027-01-02T09:00:00+13:00'), now, NZ), 'Saturday')
assert.equal(endWord(at('2026-12-30T23:30:00+13:00'), now, NZ), 'today'); assert.equal(endWord(at('2026-12-31T00:30:00+13:00'), now, NZ), 'tomorrow')
assert.equal(endWord(at('2027-01-06T09:00:00+13:00'), now, NZ), '6 January', 'a week away is a date: "Wednesday" would read as today')
assert.equal(onDay('Saturday'), 'on Saturday'); assert.equal(onDay('tomorrow'), 'tomorrow')
assert.equal(new Date(monthOn(at('2027-01-02T00:00:00Z'))).toISOString().slice(0, 10), '2027-02-02')

// ── When
const of = (end: string, o: Partial<Parameters<typeof renewalOf>[0]> = {}) => renewalOf({ state: 'ending', tier: 'club', plan: club, endMs: at(end), nowMs: now, tz: NZ, month: null, ...o })
assert.equal(of('2027-01-07T09:00:00+13:00'), null, 'more than a week to go: nothing')
const three = of('2027-01-02T09:00:00+13:00')!
assert.deepEqual([three.days, three.day, three.until, three.price, three.saved], [3, 'Saturday', '2 February', 49, null])
assert.equal(of('2026-12-28T09:00:00+13:00', { state: 'ended' })!.until, '30 January', 'after it ended, a month from today')
assert.equal(of('2027-01-02T09:00:00+13:00', { plan: { ...club, active: false } as Plan })!.price, null, 'a plan the club has stopped selling can\'t be renewed')
assert.equal(of('2027-01-02T09:00:00+13:00', { plan: null, tier: 'gold' })!.plan, 'Gold')

// ── "It saved you" only when it did, after paying for the plan
const games = (n: number, d: number) => Array.from({ length: n }, () => ({ price: 80 * (1 - d), discount: d }))
const busy = planSavings(games(8, 0.15), club, all)!, quiet = planSavings(games(1, 0.15), club, all)!
assert.deepEqual([busy.count, busy.paid, busy.saved, busy.currentCost], [8, 544, 96, 593]); assert.equal(of('2027-01-02T09:00:00+13:00', { month: busy })!.saved, 96)
assert.equal(quiet.saved, 12); assert.equal(of('2027-01-02T09:00:00+13:00', { month: quiet })!.saved, null)
assert.deepEqual(quiet.best, { key: 'casual', name: 'Casual', cost: 80, saving: 37 })
// A month that began on Casual: only the games that got the discount count towards what it saved.
assert.equal(planSavings([...games(1, 0), ...games(1, 0.15)], club, all)!.saved, 12); assert.equal(planSavings([], club, all), null)

// ── The alert
assert.deepEqual(endingWords(three, 'Pacific Padel Takapuna'), { title: 'Your Club plan ends on Saturday', body: 'Renew to keep 15% off courts at Pacific Padel Takapuna.' })
assert.equal(endingWords({ ...three, price: null }, null).body, 'You can pick another plan any time.')
console.log('Plan renewal checks passed')
