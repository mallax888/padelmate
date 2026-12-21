// Rain alerts for outdoor games (pure, client-safe). The forecast comes from lib/weather-server.ts.
import type { WxHour } from '@/lib/weather'

export const RAIN_ALERT = 60   // % chance during the game that sends an alert
export const RAIN_FREE = 50    // % chance still needed when the booker acts (a free rain cancellation or move)
export const ALERT_FROM_HOURS = 30
export const SECOND_FROM_HOURS = 3
export const LAST_HOURS = 0.5

const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }

// The wettest hour that overlaps the game.
export function gameRain(dayHours: WxHour[], start: string, durationMin = 90): { pct: number; at: string } | null {
  const s = mins(start), e = s + durationMin
  const inGame = dayHours.filter(h => { const hs = mins(h.time); return hs + 60 > s && hs < e })
  if (!inGame.length) return null
  const top = inGame.reduce((a, b) => (b.rain > a.rain ? b : a))
  return { pct: top.rain, at: top.time }
}

export type AlertState = { firstSentHoursAgo: number | null; secondSent: boolean; choice: string | null }
// Which alert (if any) is due: the first from 30 hours out; a second 3 hours before if the booker kept the game
// (or hasn't answered) and the first went out at least an hour earlier.
export function alertDue(hoursUntil: number, s: AlertState): 'first' | 'second' | null {
  if (hoursUntil <= LAST_HOURS || hoursUntil > ALERT_FROM_HOURS) return null
  if (s.firstSentHoursAgo === null) return 'first'
  if (!s.secondSent && (s.choice === null || s.choice === 'keep') && hoursUntil <= SECOND_FROM_HOURS && s.firstSentHoursAgo >= 1) return 'second'
  return null
}

// The first later day in the forecast that looks dry at the same time (under 30%).
export function dryDay(days: { date: string; hours: WxHour[] }[], afterDate: string, start: string, durationMin = 90): string | null {
  for (const d of days) {
    if (d.date <= afterDate) continue
    const r = gameRain(d.hours, start, durationMin)
    if (r && r.pct < 30) return d.date
  }
  return null
}
