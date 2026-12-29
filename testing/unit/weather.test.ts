import assert from 'node:assert/strict'
import { around, forecastLink, padelVerdict, rainWord, windWord, wxLook, type WxHour } from '../../lib/weather'

const h = (time: string, rain = 10, wind = 12, code = 2): WxHour => ({ time, temp: 20, rain, code, wind, day: true })
const day = Array.from({ length: 24 }, (_, i) => h(`${String(i).padStart(2, '0')}:00`))
const clock = (t: string) => `${parseInt(t, 10) % 12 || 12}${parseInt(t, 10) < 12 ? 'am' : 'pm'}`

const a = around(day, '18:30')!
assert.deepEqual(a.list.map(x => x.time), ['17:00', '18:00', '19:00', '20:00'])
assert.equal(a.at, 1)
assert.equal(around(day, '23:00')!.list.length, 2, 'end of the day: game hour and the one before')
assert.equal(around([], '18:00'), null)

assert.deepEqual(padelVerdict(a.list, a.at, clock), { tone: 'good', text: 'Great padel weather' })
const wetLater = [h('17:00', 90), h('18:00', 20), h('19:00', 70), h('20:00')]
assert.deepEqual(padelVerdict(wetLater, 1, clock), { tone: 'warn', text: 'Rain likely at 7pm' }, 'rain the hour before does not count; rain later does')
assert.equal(padelVerdict([h('18:00', 10, 35)], 0, clock).text, 'Windy for padel')
assert.equal(padelVerdict([h('18:00', 60, 10, 95)], 0, clock).text, 'Thunderstorms likely at 6pm')

assert.deepEqual(padelVerdict([h('10:00', 28, 13, 53)], 0, clock), { tone: 'maybe', text: 'Might be a shower at 10am' }, 'drizzle in the forecast is never great padel weather')
assert.equal(padelVerdict([h('10:00', 35)], 0, clock).tone, 'maybe'); assert.equal(rainWord(28, 53), 'Possible'); assert.equal(rainWord(28, 2), 'Unlikely')
assert.equal(rainWord(10), 'Unlikely'); assert.equal(rainWord(30), 'Possible'); assert.equal(rainWord(50), 'Likely')
assert.equal(windWord(3), 'Calm'); assert.equal(windWord(12), 'Light wind'); assert.equal(windWord(25), 'Breezy'); assert.equal(windWord(50), 'Very windy')
assert.equal(wxLook(0).word, 'Clear'); assert.equal(wxLook(0, false).icon, '🌙'); assert.equal(wxLook(63).word, 'Rain'); assert.equal(wxLook(96).word, 'Thunderstorms')

assert.deepEqual(forecastLink('New Zealand', 'Auckland'), { href: 'https://www.metservice.com/towns-cities/locations/auckland', label: 'MetService' })
assert.equal(forecastLink('New Zealand', 'Bay of Plenty').href, 'https://www.metservice.com/towns-cities/locations/bay-of-plenty')
assert.equal(forecastLink('Australia', 'Sydney').href, 'https://www.bom.gov.au/nsw/forecasts/sydney.shtml')
console.log('weather: all passed')
