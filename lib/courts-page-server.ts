// What the Courts page shows for one club: every court (closed ones too), its hours, coaches and hire. The caller has
// already been checked. What each court took is only read for the investor.
import { loadCoaches } from '@/lib/lessons-server'
import { loadHireSettings } from '@/lib/hire-server'
import { loadVenueSettings } from '@/lib/venue-settings'
import { currencyForVenueSlug } from '@/lib/currency'
import { getVenue } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { weekRange } from '@/lib/money-colours'

export type CourtRow = { id: string; name: string; type: string; about: string | null; isIndoor: boolean; isActive: boolean; price: number; peak: number | null; minutes: number; took: number | null }

export async function loadCourtsPage(admin: any, slug: string, money: boolean) {
  const { from, to } = weekRange(venueClock(slug, Date.now()).date)
  const { data: rows } = await admin.from('courts').select('id, name, type, description, is_indoor, is_active, price_per_hour, price_per_hour_peak').eq('venue_slug', slug)
  const list = ((rows ?? []) as any[]).sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true }))
  const [{ data: games }, settings, coaches, hire] = await Promise.all([
    list.length ? admin.from('bookings').select('court_id, duration_minutes, price_nzd').in('court_id', list.map(c => c.id)).in('status', ['confirmed', 'completed']).gte('date', from).lte('date', to) : { data: [] },
    loadVenueSettings(admin), loadCoaches(admin, slug, true), loadHireSettings(admin, slug),
  ])
  const sum = (id: string, f: (b: any) => number) => ((games ?? []) as any[]).filter(b => b.court_id === id).reduce((t, b) => t + f(b), 0)
  return {
    venue: { slug, name: getVenue(slug).name }, currency: currencyForVenueSlug(slug), hours: settings[slug]?.hours ?? null, coaches, hire,
    courts: list.map((c): CourtRow => ({ id: c.id, name: c.name, type: c.type ?? 'Doubles', about: c.description ?? null, isIndoor: c.is_indoor !== false, isActive: c.is_active !== false, price: Number(c.price_per_hour), peak: c.price_per_hour_peak == null ? null : Number(c.price_per_hour_peak),
      minutes: sum(c.id, b => b.duration_minutes ?? 60), took: money ? sum(c.id, b => Number(b.price_nzd) || 0) : null })),
  }
}
