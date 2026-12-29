// Weather for a game (pure, client-safe). Forecast numbers come from Open-Meteo (free, no key); the "Full forecast"
// link goes to the country's own weather service for the club's town (MetService in New Zealand).

export type WxHour = { time: string; temp: number; rain: number; code: number; wind: number; day: boolean }

// Open-Meteo's weather codes (WMO), as a picture and a word.
export function wxLook(code: number, day = true): { icon: string; word: string } {
  if (code === 0) return day ? { icon: '☀️', word: 'Clear' } : { icon: '🌙', word: 'Clear' }
  if (code <= 2) return day ? { icon: '⛅', word: 'Partly cloudy' } : { icon: '☁️', word: 'Partly cloudy' }
  if (code === 3) return { icon: '☁️', word: 'Cloudy' }
  if (code === 45 || code === 48) return { icon: '🌫️', word: 'Fog' }
  if (code >= 51 && code <= 57) return { icon: '🌦️', word: 'Drizzle' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { icon: '🌧️', word: 'Rain' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: '🌨️', word: 'Snow' }
  if (code >= 95) return { icon: '⛈️', word: 'Thunderstorms' }
  return { icon: '⛅', word: 'Mixed' }
}

export function windWord(kmh: number): string {
  if (kmh < 6) return 'Calm'
  if (kmh < 20) return 'Light wind'
  if (kmh < 30) return 'Breezy'
  if (kmh < 45) return 'Windy'
  return 'Very windy'
}

// The game's hour and the hours either side (one before, two after), from an hourly list for that day.
export function around(hours: WxHour[], gameTime: string): { list: WxHour[]; at: number } | null {
  const h = parseInt(gameTime.slice(0, 2), 10)
  const i = hours.findIndex(x => parseInt(x.time.slice(0, 2), 10) === h)
  if (i < 0) return null
  const from = Math.max(0, i - 1), to = Math.min(hours.length, i + 3)
  return { list: hours.slice(from, to), at: i - from }
}

const AU_STATE: Record<string, string> = { Sydney: 'nsw', Melbourne: 'vic', Brisbane: 'qld', Perth: 'wa', Adelaide: 'sa' }
// The full forecast for the club's town, from the country's own weather service.
export function forecastLink(country: string | null, region: string): { href: string; label: string } {
  if (country === 'New Zealand') return { href: `https://www.metservice.com/towns-cities/locations/${region.toLowerCase().replace(/[^a-z]+/g, '-')}`, label: 'MetService' }
  if (country === 'Australia') {
    const st = AU_STATE[region]
    return { href: st ? `https://www.bom.gov.au/${st}/forecasts/${region.toLowerCase()}.shtml` : 'https://www.bom.gov.au/', label: 'the Bureau of Meteorology' }
  }
  if (country === 'South Africa') return { href: 'https://www.weathersa.co.za/', label: 'SA Weather Service' }
  return { href: 'https://open-meteo.com/', label: 'Open-Meteo' }
}

export const FORECAST_DAYS = 7

// Rain, drizzle, snow or storms in the forecast's own code. Even with a low percentage, that's not "unlikely".
export const wetCode = (code: number): boolean => code >= 51
export function rainWord(pct: number, code = 0): string {
  return pct >= 50 ? 'Likely' : pct >= 30 || wetCode(code) ? 'Possible' : 'Unlikely'
}

// The one-line verdict on top of the card. Looks at the game hour and the hours after it (not the hour before).
export type Verdict = { tone: 'good' | 'maybe' | 'warn'; text: string }
export function padelVerdict(hours: WxHour[], at: number, clock: (t: string) => string): Verdict {
  const ahead = hours.slice(at)
  const storm = ahead.find(h => h.code >= 95)
  if (storm) return { tone: 'warn', text: `Thunderstorms likely at ${clock(storm.time)}` }
  const wet = ahead.find(h => h.rain >= 50)
  if (wet) return { tone: 'warn', text: `Rain likely at ${clock(wet.time)}` }
  if ((hours[at]?.wind ?? 0) >= 30) return { tone: 'warn', text: 'Windy for padel' }
  const damp = ahead.find(h => h.rain >= 30 || wetCode(h.code))
  if (damp) return { tone: 'maybe', text: `Might be a shower at ${clock(damp.time)}` }
  return { tone: 'good', text: 'Great padel weather' }
}
