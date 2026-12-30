import { NextResponse } from 'next/server'
import { getVenue } from '@/lib/venues'
import { countryOfVenue } from '@/lib/team'
import { venueClock } from '@/lib/today'
import { syncClubs } from '@/lib/clubs-sync'
import { FORECAST_DAYS, forecastLink, gameHours } from '@/lib/weather'
import { fetchForecast } from '@/lib/weather-server'

// Weather for a game at a club: the hours it is played in, and a link to the full forecast.

export async function GET(request: Request) {
  await syncClubs()
  const q = new URL(request.url).searchParams
  const club = q.get('club') ?? '', date = q.get('date') ?? '', time = q.get('time') ?? '', end = q.get('end')
  if (!/^[a-z0-9-]{2,60}$/.test(club) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}/.test(time) || (end !== null && !/^\d{2}:\d{2}/.test(end))) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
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
  const days = await fetchForecast(v.lat, v.lng)
  const day = days?.find(d => d.date === date)
  const hours = day ? gameHours(day.hours, time, end) : []
  if (!hours.length) return NextResponse.json({ state: 'none', link })
  return NextResponse.json({ state: 'ok', hours, at: 0, link }, { headers: { 'Cache-Control': 'private, max-age=600' } })
}
