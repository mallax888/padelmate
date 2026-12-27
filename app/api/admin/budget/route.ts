import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'

// The club's monthly revenue plan (Club settings → Budget). Investors only, inside their reach.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin') return NextResponse.json({ error: 'Only an investor can set the budget.' }, { status: 403 })
  const body = await request.json().catch(() => ({}))
  const slug = body?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  const raw = (body?.budget && typeof body.budget === 'object' ? body.budget : {}) as Record<string, unknown>
  const budget: Record<string, number> = {}
  for (const [m, v] of Object.entries(raw)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return NextResponse.json({ error: 'Check the months.' }, { status: 400 })
    if (v === '' || v === null || v === undefined) continue
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0 || n > 100000000) return NextResponse.json({ error: `Check the amount for ${m}.` }, { status: 400 })
    if (n > 0) budget[m] = Math.round(n)
  }
  const admin = createAdminClient() as any
  const { data: existing, error: readError } = await admin.from('venue_settings').select('venue_slug, budget').eq('venue_slug', slug).maybeSingle()
  if (readError) return NextResponse.json({ error: "Budgets aren't switched on yet. Run the 081 database change first." }, { status: 503 })
  const merged = { ...((existing?.budget ?? {}) as Record<string, number>) }
  for (const m of Object.keys(raw)) delete merged[m]
  Object.assign(merged, budget)
  const { error } = existing
    ? await admin.from('venue_settings').update({ budget: merged, updated_at: new Date().toISOString() }).eq('venue_slug', slug)
    : await admin.from('venue_settings').insert({ venue_slug: slug, budget: merged })
  if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, budget: merged })
}
