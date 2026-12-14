// Unit checks for the five starter ideas (lib/ideas.ts).
// Run: npx -y tsx@4.19.2 testing/unit/ideas.test.ts
import assert from 'node:assert/strict'
import { cleanSettings, happyHourChange, ideaCopy, ideaRunning, ideaWeek, lastMinutePercent, weeklyCandidates, type ClubIdea } from '@/lib/ideas'

let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const idea = (kind: ClubIdea['kind'], extra: Partial<ClubIdea> = {}): ClubIdea =>
  ({ id: 'i', venue_slug: 'club', kind, settings: kind === 'last_minute' ? { percent: 30, hours: 2 } : {}, status: 'trying', starts_on: '2026-12-01', ends_on: '2026-12-28', ...extra })

check('only the amounts on the card can be chosen', () => {
  assert.deepEqual(cleanSettings('happy_hour', {}), { percent: 20, start: '13:00', end: '15:00' })
  assert.deepEqual(cleanSettings('happy_hour', { percent: 10, start: '09:00' }), { percent: 10, start: '09:00', end: '11:00' })
  assert.equal(cleanSettings('happy_hour', { percent: 90 }), null)
  assert.equal(cleanSettings('happy_hour', { start: '23:00' }), null)
  assert.deepEqual(cleanSettings('last_minute', { percent: 20, hours: 9 }), { percent: 20, hours: 2 })
  assert.equal(cleanSettings('bring_friend', { credit: 1000 }), null)
  assert.deepEqual(cleanSettings('bring_friend', {}), { credit: 10 })
  assert.deepEqual(cleanSettings('welcome', { anything: 1 }), {})
})

check('an idea runs inside its four weeks, or for good once kept', () => {
  assert.equal(ideaRunning(idea('welcome'), '2026-12-10'), true)
  assert.equal(ideaRunning(idea('welcome'), '2026-12-29'), false)
  assert.equal(ideaRunning(idea('welcome'), '2026-11-30'), false)
  assert.equal(ideaRunning(idea('welcome', { status: 'kept', ends_on: null }), '2027-06-01'), true)
  assert.equal(ideaRunning(idea('welcome', { status: 'stopped' }), '2026-12-10'), false)
  assert.deepEqual(ideaWeek(idea('welcome'), '2026-12-01'), { week: 1, daysLeft: 27 })
  assert.deepEqual(ideaWeek(idea('welcome'), '2026-12-15'), { week: 3, daysLeft: 13 })
  assert.equal(ideaWeek(idea('welcome'), '2027-01-30').week, 4)
})

check('last-minute: only within 2 hours of the start, and only while running', () => {
  const now = Date.parse('2026-12-10T05:00:00Z'), h = 3600000
  const ideas = [idea('last_minute')]
  assert.equal(lastMinutePercent(ideas, 'club', '2026-12-10', now + 1.5 * h, now), 30)
  assert.equal(lastMinutePercent(ideas, 'club', '2026-12-10', now + 2 * h, now), 30)
  assert.equal(lastMinutePercent(ideas, 'club', '2026-12-10', now + 2.5 * h, now), null)
  assert.equal(lastMinutePercent(ideas, 'club', '2026-12-10', now - h, now), null)
  assert.equal(lastMinutePercent(ideas, 'other', '2026-12-10', now + h, now), null)
  assert.equal(lastMinutePercent(ideas, 'club', '2027-01-10', now + h, now), null)
})

check('happy hour takes the percent off the hourly price, at least $1', () => {
  assert.equal(happyHourChange(70, 20), -14)
  assert.equal(happyHourChange(70, 10), -7)
  assert.equal(happyHourChange(3, 10), -1)
})

check('weekly regulars: the same day and time twice, not already weekly', () => {
  const rows = [
    { user_id: 'a', date: '2026-12-01', start_time: '18:00:00', status: 'confirmed' },
    { user_id: 'a', date: '2026-12-08', start_time: '18:00:00', status: 'confirmed' },
    { user_id: 'b', date: '2026-12-02', start_time: '07:00:00', status: 'confirmed' },
    { user_id: 'b', date: '2026-12-03', start_time: '07:00:00', status: 'confirmed' },
    { user_id: 'c', date: '2026-12-01', start_time: '09:00:00', status: 'confirmed' },
    { user_id: 'c', date: '2026-12-08', start_time: '09:00:00', status: 'cancelled' },
    { user_id: 'd', date: '2026-12-01', start_time: '10:00:00', status: 'confirmed' },
    { user_id: 'd', date: '2026-12-08', start_time: '10:00:00', status: 'confirmed' },
  ]
  const got = weeklyCandidates(rows, (u) => u === 'd')
  assert.deepEqual(got.map(g => [g.userId, g.dow, g.time, g.times]), [['a', 2, '18:00', 2]])
})

check('card words', () => {
  assert.match(ideaCopy('happy_hour', { percent: 20, start: '13:00', end: '15:00' }, '$', 70).detail, /\$70 → \$56 an hour/)
  assert.equal(ideaCopy('last_minute', { percent: 30, hours: 2 }, '$').title, '30% off courts booked in the last 2 hours')
  assert.equal(ideaCopy('bring_friend', { credit: 10 }, 'R').title, 'R10 credit each for a new player')
})

console.log(`\n${pass} passed, 0 failed`)
