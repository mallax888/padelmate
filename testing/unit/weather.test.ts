import assert from 'node:assert/strict'
import { forecastLink, gameHours, padelVerdict, rainWord, windWord, wxLook, type WxHour } from '../../lib/weather'

const h = (time: string, rain = 10, wind = 12, code = 2): WxHour => ({ time, temp: 20, rain, code, wind, day: true })
const day = Array.from({ length: 24 }, (_, i) => h(`${String(i).padStart(2, '0')}:00`))
const times = (xs: WxHour[]) => xs.map(x => x.time)

// Only the hours being played.
assert.deepEqual(times(gameHours(day, '10:00', '11:30')), ['10:00', '11:00'], '10:00 to 11:30 never looks at twelve')
assert.deepEqual(times(gameHours(day, '10:00:00', '11:00:00')), ['10:00'], 'an hour is an hour: ending on the hour does not count the next one')
assert.deepEqual(times(gameHours(day, '18:30', '20:00')), ['18:00', '19:00'])
assert.deepEqual(times(gameHours(day, '18:30')), ['18:00', '19:00'], 'no end given: 90 minutes')
assert.deepEqual(times(gameHours(day, '23:00', '00:00')), ['23:00'], 'an end at midnight stops with the day')
assert.deepEqual(gameHours([], '18:00', '19:30'), [])

assert.deepEqual(padelVerdict(gameHours(day, '18:00', '19:30')), { tone: 'good', text: 'Great padel weather' })
const later = [h('09:00', 90), h('10:00', 20), h('11:00', 20), h('12:00', 80)]
assert.deepEqual(padelVerdict(gameHours(later, '10:00', '11:30')), { tone: 'good', text: 'Great padel weather' }, 'rain before or after the game does not count')
assert.deepEqual(padelVerdict([h('18:00', 20), h('19:00', 70)]), { tone: 'warn', text: 'Rain likely during your game' })
assert.equal(padelVerdict([h('18:00', 10, 12), h('19:00', 10, 35)]).text, 'Windy for padel')
assert.equal(padelVerdict([h('18:00', 60, 10, 95)]).text, 'Thunderstorms likely during your game')
assert.deepEqual(padelVerdict([h('10:00', 28, 13, 53)]), { tone: 'maybe', text: 'Might be a shower during your game' }, 'drizzle in the forecast is never great padel weather')
assert.equal(padelVerdict([h('10:00', 35)]).tone, 'maybe'); assert.equal(rainWord(28, 53), 'Possible'); assert.equal(rainWord(28, 2), 'Unlikely')
assert.equal(rainWord(10), 'Unlikely'); assert.equal(rainWord(30), 'Possible'); assert.equal(rainWord(50), 'Likely')
assert.equal(windWord(3), 'Calm'); assert.equal(windWord(12), 'Light wind'); assert.equal(windWord(25), 'Breezy'); assert.equal(windWord(50), 'Very windy')
assert.equal(wxLook(0).word, 'Clear'); assert.equal(wxLook(0, false).icon, 'moon'); assert.equal(wxLook(63).word, 'Rain'); assert.equal(wxLook(96).word, 'Thunderstorms')

assert.deepEqual(forecastLink('New Zealand', 'Auckland'), { href: 'https://www.metservice.com/towns-cities/locations/auckland', label: 'MetService' })
assert.equal(forecastLink('New Zealand', 'Bay of Plenty').href, 'https://www.metservice.com/towns-cities/locations/bay-of-plenty')
assert.equal(forecastLink('Australia', 'Sydney').href, 'https://www.bom.gov.au/nsw/forecasts/sydney.shtml')
console.log('weather: all passed')
