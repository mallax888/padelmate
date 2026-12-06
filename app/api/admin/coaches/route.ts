import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { validateWeek } from '@/lib/venue-hours'
import { lessonsMissing } from '@/lib/lessons-server'

const price = (v: unknown): number | null | 'bad' => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n > 0 && n <= 2000 ? Math.round(n * 100) / 100 : 'bad'
}

// Add or change a coach (Club settings › Coaches). Owners, inside their reach. Managers too, for everything but the
// prices: a coach a manager adds has none until the owner sets them, and players don't see a coach without a price.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only an owner can change coaches.' }, { status: 403 })
  const owner = caller.role === 'admin'
  const b = await request.json().catch(() => ({}))
  const slug = b?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  const name = String(b.name ?? '').trim().slice(0, 60)
  if (!name) return NextResponse.json({ error: 'Add the coach’s name.' }, { status: 400 })
  const prices = { price_30: price(b.price30), price_60: price(b.price60), price_90: price(b.price90) }
  if (owner && Object.values(prices).includes('bad')) return NextResponse.json({ error: 'Prices are dollars, above 0.' }, { status: 400 })
  if (owner && Object.values(prices).every(p => p === null)) return NextResponse.json({ error: 'Add a price for at least one length.' }, { status: 400 })
  const week = validateWeek(b.hours)
  if ('error' in week) return NextResponse.json({ error: week.error }, { status: 400 })
  // A manager's save never touches the prices (an update keeps them; a new coach starts with none).
  const row = { venue_slug: slug, name, focus: String(b.focus ?? '').trim().slice(0, 80) || null, ...(owner || typeof b.id !== 'string' ? (owner ? prices : { price_30: null, price_60: null, price_90: null }) : {}), hours: week.hours, active: b.active !== false }
  const admin = createAdminClient() as any
  const { data, error } = typeof b.id === 'string'
    ? await admin.from('coaches').update(row).eq('id', b.id).eq('venue_slug', slug).select('id').maybeSingle()
    : await admin.from('coaches').insert(row).select('id').single()
  if (lessonsMissing(error)) return NextResponse.json({ error: 'Lessons aren’t switched on yet. Run the 055 database change first.' }, { status: 503 })
  if (error || !data) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, id: data.id })
}
