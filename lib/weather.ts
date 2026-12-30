// Weather for a game (pure, client-safe). Forecast numbers come from Open-Meteo (free, no key); the "Full forecast"
// link goes to the country's own weather service for the club's town (MetService in New Zealand).

export type WxHour = { time: string; temp: number; rain: number; code: number; wind: number; day: boolean }

// Open-Meteo's weather codes (WMO), as a drawn picture (components/weather/WxIcon.tsx) and a word.
export type WxPicture = 'sun' | 'moon' | 'suncloud' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm'
export function wxLook(code: number, day = true): { icon: WxPicture; word: string } {
  if (code === 0) return { icon: day ? 'sun' : 'moon', word: 'Clear' }
  if (code <= 2) return { icon: day ? 'suncloud' : 'cloud', word: 'Partly cloudy' }
  if (code === 3) return { icon: 'cloud', word: 'Cloudy' }
  if (code === 45 || code === 48) return { icon: 'fog', word: 'Fog' }
  if (code >= 51 && code <= 57) return { icon: 'rain', word: 'Drizzle' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { icon: 'rain', word: 'Rain' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: 'snow', word: 'Snow' }
  if (code >= 95) return { icon: 'storm', word: 'Thunderstorms' }
  return { icon: 'suncloud', word: 'Mixed' }
}

export function windWord(kmh: number): string {
  if (kmh < 6) return 'Calm'
  if (kmh < 20) return 'Light wind'
  if (kmh < 30) return 'Breezy'
  if (kmh < 45) return 'Windy'
  return 'Very windy'
}

// The hours a game is played in, from an hourly list for that day: 10:00 to 11:30 is the 10 o'clock and 11 o'clock hours.
// Never the hours before or after it. Without an end it counts 90 minutes; an end at or past midnight stops with the day.
const toMins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
export function gameHours(hours: WxHour[], start: string, end?: string | null): WxHour[] {
  const from = toMins(start), stop = end ? toMins(end) : from + 90, to = stop > from ? stop : 24 * 60
  return hours.filter(h => { const at = toMins(h.time); return at + 60 > from && at < to })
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

// The one-line verdict on top of the card, about the hours being played and nothing else.
export type Verdict = { tone: 'good' | 'maybe' | 'warn'; text: string }
export function padelVerdict(game: WxHour[]): Verdict {
  if (game.some(h => h.code >= 95)) return { tone: 'warn', text: 'Thunderstorms likely during your game' }
  if (game.some(h => h.rain >= 50)) return { tone: 'warn', text: 'Rain likely during your game' }
  if (game.some(h => h.wind >= 30)) return { tone: 'warn', text: 'Windy for padel' }
  if (game.some(h => h.rain >= 30 || wetCode(h.code))) return { tone: 'maybe', text: 'Might be a shower during your game' }
  return { tone: 'good', text: 'Great padel weather' }
}
