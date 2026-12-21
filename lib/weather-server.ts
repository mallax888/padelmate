// Server-only: hourly forecasts from Open-Meteo (free, no key), cached an hour per place by Next's fetch cache.
// OPEN_METEO_URL points tests at a stand-in service.
import { FORECAST_DAYS, type WxHour } from '@/lib/weather'

export type WxDay = { date: string; hours: WxHour[] }

export async function fetchForecast(lat: number, lng: number): Promise<WxDay[] | null> {
  const apiRoot = process.env.OPEN_METEO_URL || 'https://api.open-meteo.com'
  const url = `${apiRoot}/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m,is_day&timezone=auto&forecast_days=${FORECAST_DAYS + 1}`
  try {
    // WEATHER_CACHE_SECONDS=0 (the test kit) asks the stand-in service every time.
    const keep = Number(process.env.WEATHER_CACHE_SECONDS ?? 3600)
    const res = await fetch(url, { ...(keep > 0 ? { next: { revalidate: keep } } : { cache: 'no-store' as const }), signal: AbortSignal.timeout(6000) })
    if (!res.ok) return null
    const h = (await res.json())?.hourly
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
