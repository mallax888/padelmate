import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'

// What the club cost to set up, and profit it made before PadelTech (Club settings → Budget), for "Paying back the
// club" on Numbers. Investors only, inside their reach. An empty set-up cost clears it.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin') return NextResponse.json({ error: 'Only an investor can set the set-up cost.' }, { status: 403 })
  const body = await request.json().catch(() => ({}))
  const slug = body?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  const num = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v))
  const cost = num(body?.setupCost), before = num(body?.profitBefore)
  if (cost !== null && (!Number.isFinite(cost) || cost < 0 || cost > 1000000000)) return NextResponse.json({ error: 'Check what the club cost to set up.' }, { status: 400 })
  if (before !== null && (!Number.isFinite(before) || before < 0 || before > 1000000000)) return NextResponse.json({ error: 'Check the profit before PadelTech.' }, { status: 400 })
  const row = { setup_cost: cost && cost > 0 ? Math.round(cost) : null, profit_before: before && before > 0 ? Math.round(before) : null }
  const admin = createAdminClient() as any
  const { data: existing, error: readError } = await admin.from('venue_settings').select('venue_slug, setup_cost').eq('venue_slug', slug).maybeSingle()
  if (readError) return NextResponse.json({ error: "Set-up cost isn't switched on yet. Run the 082 database change first." }, { status: 503 })
  const { error } = existing
    ? await admin.from('venue_settings').update({ ...row, updated_at: new Date().toISOString() }).eq('venue_slug', slug)
    : await admin.from('venue_settings').insert({ venue_slug: slug, ...row })
  if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, ...row })
}
