import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { isStepKey } from '@/lib/starter-pack'

// Tick (or untick) a "Your first week" step in the club's starter pack (database 060). Owners and managers, for clubs
// in their reach.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only the club team can do this.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  const slug = b?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  if (!isStepKey(b.step)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const admin = createAdminClient() as any
  const { error } = b.done === false
    ? await admin.from('starter_pack').delete().eq('venue_slug', slug).eq('step', b.step)
    : await admin.from('starter_pack').upsert({ venue_slug: slug, step: b.step, done_by: caller.id, done_at: new Date().toISOString() }, { onConflict: 'venue_slug,step', ignoreDuplicates: true })
  if (error) {
    if (/starter_pack/.test(error.message ?? '')) return NextResponse.json({ error: 'Run database update 060 first.' }, { status: 503 })
    console.error('Could not save starter pack step', slug, b.step, error)
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
