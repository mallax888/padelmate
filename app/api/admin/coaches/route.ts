import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { validateWeek } from '@/lib/venue-hours'
import { lessonsMissing } from '@/lib/lessons-server'
import { firstName, noteOwners } from '@/lib/owner-notes-server'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'

const price = (v: unknown): number | null | 'bad' => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n > 0 && n <= 2000 ? Math.round(n * 100) / 100 : 'bad'
}

// Add or change a coach (Club settings › Coaches). Owners and managers, inside their reach, prices included. When a
// manager sets or changes a coach's prices, the club's owners get a short note.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only an investor can change coaches.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  const slug = b?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  const name = String(b.name ?? '').trim().slice(0, 60)
  if (!name) return NextResponse.json({ error: 'Add the coach’s name.' }, { status: 400 })
  const prices = { price_30: price(b.price30), price_60: price(b.price60), price_90: price(b.price90) }
  if (Object.values(prices).includes('bad')) return NextResponse.json({ error: 'Prices are dollars, above 0.' }, { status: 400 })
  if (Object.values(prices).every(p => p === null)) return NextResponse.json({ error: 'Add a price for at least one length.' }, { status: 400 })
  const week = validateWeek(b.hours)
  if ('error' in week) return NextResponse.json({ error: week.error }, { status: 400 })
  const row = { venue_slug: slug, name, focus: String(b.focus ?? '').trim().slice(0, 80) || null, ...prices, hours: week.hours, active: b.active !== false }
  const admin = createAdminClient() as any
  const before = typeof b.id === 'string' && caller.role === 'staff'
    ? (await admin.from('coaches').select('price_30, price_60, price_90').eq('id', b.id).eq('venue_slug', slug).maybeSingle()).data : null
  const { data, error } = typeof b.id === 'string'
    ? await admin.from('coaches').update(row).eq('id', b.id).eq('venue_slug', slug).select('id').maybeSingle()
    : await admin.from('coaches').insert(row).select('id').single()
  if (lessonsMissing(error)) return NextResponse.json({ error: 'Lessons aren’t switched on yet. Run the 055 database change first.' }, { status: 503 })
  if (error || !data) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  if (caller.role === 'staff') {
    const changed = !before || (['price_30', 'price_60', 'price_90'] as const).some(k => Number(before[k] ?? 0) !== Number((prices as any)[k] ?? 0))
    const list = ([['30 min', prices.price_30], ['1 hour', prices.price_60], ['90 min', prices.price_90]] as const).filter(([, v]) => v != null).map(([l, v]) => `${l} ${formatPrice(Number(v), currencyForVenueSlug(slug))}`).join(', ')
    if (changed) await noteOwners(admin, slug, `${firstName(caller.name)} ${before ? 'changed' : 'set'} ${name}'s lesson prices: ${list}.`, { type: 'price_change', byId: caller.id })
  }
  return NextResponse.json({ ok: true, id: data.id })
}
