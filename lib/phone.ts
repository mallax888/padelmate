// Mobile numbers: what a player types (021 123 4567, +64 21 123 4567, 082 555 1234) made into one stored form
// (+64211234567), so reminders and club texts can go to it. Client-safe.
import { COUNTRIES, getVenue, VENUES } from '@/lib/venues'

type Rule = { code: string; national: RegExp; example: string }
const RULES: Record<string, Rule> = {
  'New Zealand': { code: '64', national: /^2\d{7,9}$/, example: '021 123 4567' },
  'Australia': { code: '61', national: /^4\d{8}$/, example: '0412 345 678' },
  'South Africa': { code: '27', national: /^[6-8]\d{8}$/, example: '082 123 4567' },
}

// The country a club is in, by its slug (New Zealand when there is no club to go by).
export function countryForSlug(slug: string | null | undefined): string {
  if (!slug || !VENUES.some(v => v.slug === slug)) return 'New Zealand'
  const region = getVenue(slug).region
  return COUNTRIES.find(c => c.regions.includes(region))?.name ?? 'New Zealand'
}

export const mobileExample = (country: string) => (RULES[country] ?? RULES['New Zealand']).example

// The stored form (+ and digits), or null when it isn't a mobile number we can text.
export function normalizeMobile(raw: unknown, country = 'New Zealand'): string | null {
  if (typeof raw !== 'string') return null
  let s = raw.trim().replace(/[\s().-]/g, '')
  if (!s) return null
  if (s.startsWith('00')) s = '+' + s.slice(2)
  if (s.startsWith('+')) {
    if (!/^\+\d{8,15}$/.test(s)) return null
    // A number from one of our countries still has to be a mobile there.
    for (const r of Object.values(RULES)) if (s.startsWith('+' + r.code)) return r.national.test(s.slice(1 + r.code.length)) ? s : null
    return s
  }
  const rule = RULES[country] ?? RULES['New Zealand']
  if (!/^0\d+$/.test(s)) return null
  const national = s.slice(1)
  return rule.national.test(national) ? `+${rule.code}${national}` : null
}

// When we don't know the country yet (signing up): the way it's written says which one it is, because the three never overlap.
export const mobileAnywhere = (raw: unknown): string | null => Object.keys(RULES).map(c => normalizeMobile(raw, c)).find(Boolean) ?? null

// The way people write it at home: +64211234567 → 021 123 4567. Anything else is shown as stored.
export function localMobile(e164: string | null | undefined): string {
  if (!e164) return ''
  for (const r of Object.values(RULES)) {
    if (!e164.startsWith('+' + r.code)) continue
    const n = '0' + e164.slice(1 + r.code.length)
    return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : n.length === 11 ? `${n.slice(0, 3)} ${n.slice(3, 7)} ${n.slice(7)}` : `${n.slice(0, 3)} ${n.slice(3)}`
  }
  return e164
}

// For the front desk's list: 021 ••• 567.
export const maskedMobile = (e164: string | null | undefined) => {
  const l = localMobile(e164)
  return l ? `${l.slice(0, 3)} ••• ${l.slice(-3)}` : ''
}
