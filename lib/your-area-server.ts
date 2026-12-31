// Your area on the server: the home club, else the city and country the request comes from (Vercel's location
// headers; absent when running locally, where nothing is assumed).
import { headers } from 'next/headers'
import { areaFor, gameCountries, type Area } from '@/lib/your-area'

export function areaFromRequest(homeSlug: string | null | undefined): Area {
  const h = headers()
  const num = (k: string) => { const v = h.get(k); const n = v == null ? NaN : Number(v); return Number.isFinite(n) ? n : null }
  let city = h.get('x-vercel-ip-city')
  try { city = city ? decodeURIComponent(city) : null } catch { /* keep as sent */ }
  return areaFor({ homeSlug, ipCountry: h.get('x-vercel-ip-country'), ipCity: city, ipLat: num('x-vercel-ip-latitude'), ipLng: num('x-vercel-ip-longitude') })
}

export const gameCountriesFromRequest = (homeSlug: string | null | undefined): string[] => gameCountries(homeSlug, headers().get('x-vercel-ip-country'))
