// Lessons rules (lib/lessons.ts): prices per length, and the free start times (coach hours, club hours, coach busy,
// a court free for the whole lesson, nothing already started).
// Run: npx -y tsx@4.19.2 testing/unit/lessons.test.ts
import assert from 'node:assert/strict'
import { freeLessonTimes, lessonPrice, lengthsOf, fromPrice, coachFrom } from '@/lib/lessons'
let pass = 0
const check = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS ' + name) }
const week = (open: string, close: string) => ({ mon: { open, close }, tue: { open, close }, wed: { open, close }, thu: { open, close }, fri: { open, close }, sat: null, sun: null })
const coach = coachFrom({ id: 'c', venue_slug: 'x', name: 'Sam Rivera', price_30: null, price_60: '90', price_90: 130, hours: week('09:00', '12:00'), active: true })
const MON = '2026-12-07'
check('prices: only the lengths the coach offers; "from" is the lowest', () => {
  assert.equal(lessonPrice(coach, 60), 90); assert.equal(lessonPrice(coach, 30), null); assert.equal(lessonPrice(coach, 45), null)
  assert.deepEqual(lengthsOf(coach), [60, 90]); assert.equal(fromPrice(coach), 90)
})
check('times sit inside both the coach\'s and the club\'s hours, on the half hour', () => {
  const t = freeLessonTimes({ coachHours: coach.hours, clubDay: { open: '10:00', close: '22:00' }, date: MON, minutes: 60, courts: ['a'], courtBusy: {}, coachBusy: [], nowMinOnDate: null })
  assert.deepEqual(t.map(x => x.time), ['10:00', '10:30', '11:00'])
})
check('a coach already teaching is not offered; a busy court gives way to the next free one', () => {
  const t = freeLessonTimes({ coachHours: coach.hours, clubDay: { open: '07:00', close: '22:00' }, date: MON, minutes: 60, courts: ['a', 'b'],
    courtBusy: { a: [[600, 660]] }, coachBusy: [[540, 600]], nowMinOnDate: null })
  assert.deepEqual(t.map(x => `${x.time}@${x.courtId}`), ['10:00@b', '10:30@b', '11:00@a'])
})
check('every court taken: no time; a closed day or a day the coach is off: no times; started times are gone', () => {
  assert.equal(freeLessonTimes({ coachHours: coach.hours, clubDay: { open: '07:00', close: '22:00' }, date: MON, minutes: 60, courts: ['a'], courtBusy: { a: [[0, 1440]] }, coachBusy: [], nowMinOnDate: null }).length, 0)
  assert.equal(freeLessonTimes({ coachHours: coach.hours, clubDay: null, date: MON, minutes: 60, courts: ['a'], courtBusy: {}, coachBusy: [], nowMinOnDate: null }).length, 0)
  assert.equal(freeLessonTimes({ coachHours: coach.hours, clubDay: { open: '07:00', close: '22:00' }, date: '2026-12-12', minutes: 60, courts: ['a'], courtBusy: {}, coachBusy: [], nowMinOnDate: null }).length, 0)
  assert.deepEqual(freeLessonTimes({ coachHours: coach.hours, clubDay: { open: '07:00', close: '22:00' }, date: MON, minutes: 60, courts: ['a'], courtBusy: {}, coachBusy: [], nowMinOnDate: 600 }).map(x => x.time), ['10:30', '11:00'])
})
console.log(`\n${pass} passed, 0 failed`)
