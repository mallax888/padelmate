import { NextResponse } from 'next/server'
import { getVenue } from '@/lib/venues'
import { countryOfVenue } from '@/lib/team'
import { venueClock } from '@/lib/today'
import { syncClubs } from '@/lib/clubs-sync'
import { FORECAST_DAYS, around, forecastLink, type WxHour } from '@/lib/weather'

// Weather for a game at a club: the game's hour and the hours around it, and a link to the full forecast.
// Forecasts come from Open-Meteo, fetched at most once an hour per club (Next's cache) — no key needed.
const BASE = process.env.OPEN_METEO_URL || 'https://api.open-meteo.com'
type Day = { date: string; hours: WxHour[] }

async function forecast(lat: number, lng: number): Promise<Day[] | null> {
  const url = `${BASE}/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m,is_day&timezone=auto&forecast_days=${FORECAST_DAYS + 1}`
  try {
    const res = await fetch(url, { next: { revalidate: 3600 }, signal: AbortSignal.timeout(6000) })
    if (!res.ok) return null
    const j = await res.json()
    const h = j?.hourly
    if (!h?.time?.length) return null
    const days = new Map<string, WxHour[]>()
    h.time.forEach((t: string, i: number) => {
      const [date, time] = t.split('T')
      const row: WxHour = { time, temp: Math.round(h.temperature_2m[i]), rain: Math.round(h.precipitation_probability?.[i] ?? 0), code: h.weather_code[i], wind: Math.round(h.wind_speed_10m[i]), day: h.is_day?.[i] !== 0 }
      days.set(date, [...(days.get(date) ?? []), row])
    })
    return Array.from(days.entries()).map(([date, hours]) => ({ date, hours }))
  } catch { return null }
}

export async function GET(request: Request) {
  await syncClubs()
  const q = new URL(request.url).searchParams
  const club = q.get('club') ?? '', date = q.get('date') ?? '', time = q.get('time') ?? ''
  if (!/^[a-z0-9-]{2,60}$/.test(club) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(time)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const v = getVenue(club)
  if (!v || v.lat == null || v.lng == null) return NextResponse.json({ state: 'none' })
  const link = forecastLink(countryOfVenue(club), v.region)
  const today = venueClock(club, Date.now()).date
  const dayGap = Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86400000)
  if (dayGap < 0) return NextResponse.json({ state: 'none' })
  if (dayGap > FORECAST_DAYS) {
    const from = new Date(Date.parse(date + 'T12:00:00Z') - FORECAST_DAYS * 86400000).toISOString().slice(0, 10)
    return NextResponse.json({ state: 'later', from, link })
  }
  const days = await forecast(v.lat, v.lng)
  const day = days?.find(d => d.date === date)
  const near = day ? around(day.hours, time) : null
  if (!near) return NextResponse.json({ state: 'none', link })
  return NextResponse.json({ state: 'ok', hours: near.list, at: near.at, link }, { headers: { 'Cache-Control': 'private, max-age=600' } })
}
