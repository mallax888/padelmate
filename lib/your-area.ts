// "Your area": the country and city a player's club lists start in, so nobody scrolls past every club in the world.
// Your home club decides it when you have one; otherwise the rough city and country your phone is connecting from
// (sent with every page by the host, Vercel: no location pop-up, nothing saved). Pure, so the screens and tests share it.
import { COUNTRIES, VENUES } from '@/lib/venues'
import { distanceKm, type LatLng } from '@/lib/nearby'

export type Area = { country: string | null; city: string | null; pos: LatLng | null; from: 'home' | 'connection' | null }
export const NO_AREA: Area = { country: null, city: null, pos: null, from: null }

export type AreaInput = { homeSlug?: string | null; ipCountry?: string | null; ipCity?: string | null; ipLat?: number | null; ipLng?: number | null }

const clubPos = (slugOrRegion: { slug?: string; region?: string }): LatLng | null => {
  const v = VENUES.find(x => (slugOrRegion.slug ? x.slug === slugOrRegion.slug : x.region === slugOrRegion.region) && x.lat != null && x.lng != null)
  return v ? { lat: v.lat!, lng: v.lng! } : null
}

export function areaFor(i: AreaInput): Area {
  const home = i.homeSlug ? VENUES.find(v => v.slug === i.homeSlug) : null
  if (home) {
    const country = COUNTRIES.find(c => c.regions.includes(home.region))?.name ?? null
    return { country, city: home.region, pos: clubPos({ slug: home.slug }), from: 'home' }
  }
  const country = i.ipCountry ? COUNTRIES.find(c => c.code === i.ipCountry!.toUpperCase()) : null
  if (!country) return NO_AREA
  const pos = i.ipLat != null && i.ipLng != null && Number.isFinite(i.ipLat) && Number.isFinite(i.ipLng) ? { lat: i.ipLat, lng: i.ipLng } : null
  const named = i.ipCity ? country.regions.find(r => r.toLowerCase() === i.ipCity!.toLowerCase()) : undefined
  // Not one of our cities by name (a suburb, a small town): the city of the nearest club in that country.
  let city = named ?? null
  if (!city && pos) {
    let best: { region: string; km: number } | null = null
    for (const v of VENUES) if (country.regions.includes(v.region) && v.lat != null && v.lng != null) {
      const km = distanceKm(pos, { lat: v.lat, lng: v.lng })
      if (!best || km < best.km) best = { region: v.region, km }
    }
    city = best?.region ?? null
  }
  return { country: country.name, city, pos: pos ?? (city ? clubPos({ region: city }) : null), from: 'connection' }
}

// Cities in your area's order: your city first, then the rest of your country by distance (or as listed).
export function citiesFirst<T extends string>(cities: T[], area: Area): T[] {
  const km = (c: T) => { const p = clubPos({ region: c }); return area.pos && p ? distanceKm(area.pos, p) : Infinity }
  return [...cities].sort((a, b) => (a === area.city ? -1 : b === area.city ? 1 : km(a) - km(b)))
}

// How far a city is from you, for "640 km away"; null when we don't know where you are or where it is.
export function cityKm(city: string, area: Area): number | null {
  const p = clubPos({ region: city })
  return area.pos && p ? Math.round(distanceKm(area.pos, p)) : null
}

// Whether a club is in your country (true when we don't know your country, so nothing is hidden).
export function inYourCountry(region: string, area: Area): boolean {
  if (!area.country) return true
  return COUNTRIES.find(c => c.name === area.country)?.regions.includes(region) ?? true
}

// The countries whose open games are for you: your home club's and, when you're travelling, the one you're in. Empty when
// neither is known (then nothing is hidden).
export function gameCountries(homeSlug: string | null | undefined, ipCountry: string | null | undefined): string[] {
  const both = [areaFor({ homeSlug }).country, areaFor({ ipCountry }).country].filter((c): c is string => !!c)
  return Array.from(new Set(both))
}
export function inCountries(slug: string | null | undefined, countries: string[]): boolean {
  const v = VENUES.find(x => x.slug === slug)
  return countries.length === 0 || !v || COUNTRIES.some(c => countries.includes(c.name) && c.regions.includes(v.region))
}
