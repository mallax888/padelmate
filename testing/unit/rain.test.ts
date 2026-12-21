import assert from 'node:assert/strict'
import { alertDue, dryDay, gameRain, RAIN_ALERT, RAIN_FREE } from '../../lib/rain'
import type { WxHour } from '../../lib/weather'

const day = (wet: Record<number, number> = {}): WxHour[] => Array.from({ length: 24 }, (_, i) => ({ time: `${String(i).padStart(2, '0')}:00`, temp: 20, rain: wet[i] ?? 5, code: 2, wind: 10, day: true }))

// The wettest hour that overlaps the game (a 90-minute game at 6pm covers the 6pm and 7pm hours).
assert.deepEqual(gameRain(day({ 18: 40, 19: 85, 20: 90 }), '18:00', 90), { pct: 85, at: '19:00' })
assert.deepEqual(gameRain(day({ 17: 90 }), '18:00', 60), { pct: 5, at: '18:00' }, 'the hour before does not count')
assert.deepEqual(gameRain(day({ 18: 70 }), '18:30', 60), { pct: 70, at: '18:00' }, 'a half-past start overlaps the hour it starts in')
assert.equal(gameRain([], '18:00'), null)

// When alerts go out.
const none = { firstSentHoursAgo: null, secondSent: false, choice: null }
assert.equal(alertDue(31, none), null, 'too far off')
assert.equal(alertDue(30, none), 'first')
assert.equal(alertDue(2, none), 'first', 'a late forecast still gets one alert')
assert.equal(alertDue(0.4, none), null, 'too late to help')
assert.equal(alertDue(10, { firstSentHoursAgo: 12, secondSent: false, choice: null }), null, 'no second until 3 hours before')
assert.equal(alertDue(2.5, { firstSentHoursAgo: 20, secondSent: false, choice: null }), 'second')
assert.equal(alertDue(2.5, { firstSentHoursAgo: 20, secondSent: false, choice: 'keep' }), 'second', 'kept games get the 3-hour check')
assert.equal(alertDue(2.5, { firstSentHoursAgo: 20, secondSent: false, choice: 'indoor' }), null, 'moved indoors: nothing more')
assert.equal(alertDue(2.5, { firstSentHoursAgo: 0.5, secondSent: false, choice: null }), null, 'not two alerts in a row')
assert.equal(alertDue(2.5, { firstSentHoursAgo: 20, secondSent: true, choice: null }), null, 'only one second alert')

// The first later day that looks dry at the same time.
const days = [{ date: '2026-12-27', hours: day({ 18: 90 }) }, { date: '2026-12-28', hours: day({ 18: 60 }) }, { date: '2026-12-29', hours: day() }]
assert.equal(dryDay(days, '2026-12-27', '18:00'), '2026-12-29')
assert.equal(dryDay(days.slice(0, 2), '2026-12-27', '18:00'), null)
assert.ok(RAIN_FREE <= RAIN_ALERT, 'acting is allowed a little below the alert line, so a dropping forecast does not trap anyone')
console.log('rain: all passed')
