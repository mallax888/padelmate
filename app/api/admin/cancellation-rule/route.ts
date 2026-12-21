import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { validateRule } from '@/lib/cancellation-rules'

// A club's cancellation rule: how long before play is free, and what happens after. Owners only, inside their reach.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin') return NextResponse.json({ error: 'Only an investor can change club settings.' }, { status: 403 })
  const body = await request.json().catch(() => ({}))
  const slug = body?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  // The rain switch (database 073): are rain cancellations of outdoor games refunded in full?
  if (typeof body?.rainRefund === 'boolean' && Object.keys(body).filter(k => k !== 'venueSlug').length === 1) {
    const db = createAdminClient() as any
    const probe = await db.from('cancellation_rules').select('rain_refund').limit(1)
    if (probe.error) return NextResponse.json({ error: "The rain switch isn't on yet. Run the 073 database change first." }, { status: 503 })
    const { data: has } = await db.from('cancellation_rules').select('venue_slug').eq('venue_slug', slug).maybeSingle()
    const { error } = has
      ? await db.from('cancellation_rules').update({ rain_refund: body.rainRefund, updated_at: new Date().toISOString() }).eq('venue_slug', slug)
      : await db.from('cancellation_rules').insert({ venue_slug: slug, rain_refund: body.rainRefund })
    if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
    return NextResponse.json({ ok: true })
  }
  const v = validateRule(body)
  if ('error' in v) return NextResponse.json({ error: v.error }, { status: 400 })

  const admin = createAdminClient() as any
  const fields: any = { updated_at: new Date().toISOString() }
  if (v.value.freeHours !== undefined) fields.free_hours = v.value.freeHours
  if (v.value.after !== undefined) fields.after_action = v.value.after
  const unavailable = NextResponse.json({ error: "Cancellation rules aren't switched on yet. Run the 037 database change first." }, { status: 503 })
  const { data: existing, error: readError } = await admin.from('cancellation_rules').select('venue_slug').eq('venue_slug', slug).maybeSingle()
  if (readError) return unavailable
  const { error } = existing
    ? await admin.from('cancellation_rules').update(fields).eq('venue_slug', slug)
    : await admin.from('cancellation_rules').insert({ venue_slug: slug, ...fields })
  if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}
