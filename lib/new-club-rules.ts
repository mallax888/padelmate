// Making a brand-new club from a "Start a club" request, as pure rules (tested on their own): its web address name
// (slug), its country (one PadelTech is in), its city spelled the way the app spells it, and a sensible court count.
import type { NewClub } from '@/lib/venues'

type CountryLite = { name: string; regions: string[] }
type RequestLite = { name: string; country: string; city: string; address?: string | null; courts?: number | null }

// What people type for the countries PadelTech is in.
const COUNTRY_WORDS: Record<string, string> = {
  'new zealand': 'New Zealand', nz: 'New Zealand', aotearoa: 'New Zealand', 'aotearoa new zealand': 'New Zealand',
  'south africa': 'South Africa', sa: 'South Africa', rsa: 'South Africa', za: 'South Africa',
  australia: 'Australia', au: 'Australia', aus: 'Australia',
}
const squash = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()

export function matchCountry(typed: string, countries: CountryLite[]): string | null {
  const t = squash(typed).toLowerCase().replace(/\./g, '')
  const named = countries.find(c => c.name.toLowerCase() === t)?.name ?? COUNTRY_WORDS[t]
  return named && countries.some(c => c.name === named) ? named : null
}

// The city as the app spells it: an existing city in that country whatever the capitals, else Title Case.
export function tidyCity(typed: string, regions: string[]): string {
  const t = squash(typed)
  return regions.find(r => r.toLowerCase() === t.toLowerCase()) ?? t.toLowerCase().replace(/(^|[\s-])[a-z]/g, m => m.toUpperCase())
}

// A web address name from the club's name: lowercase words joined by dashes, unique among `taken`.
export function slugFor(name: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  let base = squash(name).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '')
  if (base.length < 3) base = `club-${base || 'new'}`
  let slug = base, n = 2
  while (used.has(slug)) slug = `${base}-${n++}`
  return slug
}

export function planNewClub(r: RequestLite, countries: CountryLite[], takenSlugs: Iterable<string>): { club: NewClub } | { error: string } {
  const name = squash(r.name ?? '')
  if (name.length < 2 || name.length > 80) return { error: 'The club name needs to be 2 to 80 characters.' }
  const country = matchCountry(r.country ?? '', countries)
  if (!country) return { error: `PadelTech isn't taking clubs in "${squash(r.country ?? '') || 'that country'}" yet (only ${countries.map(c => c.name).join(', ')}).` }
  const cityTyped = squash(r.city ?? '')
  if (cityTyped.length < 2 || cityTyped.length > 60) return { error: 'The request needs a city.' }
  const region = tidyCity(cityTyped, countries.find(c => c.name === country)!.regions)
  const courts = Math.max(0, Math.min(40, Math.floor(Number(r.courts) || 0)))
  return { club: { slug: slugFor(name, takenSlugs), name, country, region, address: squash(r.address ?? '').slice(0, 200), courts } }
}
