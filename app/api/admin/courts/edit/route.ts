import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'

// Rename a court, say whether it is indoor, or close / reopen it. Owners and managers, inside their reach. Never the
// price (that stays in the owner's Club settings). A court can't be closed while it has games coming up.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only the club team can change courts.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.courtId !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: court } = await admin.from('courts').select('id, name, venue_slug').eq('id', b.courtId).maybeSingle()
  if (!court) return NextResponse.json({ error: 'We could not find that court.' }, { status: 404 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: court.venue_slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })

  const update: Record<string, unknown> = {}
  if (b.name !== undefined) {
    const name = typeof b.name === 'string' ? b.name.trim() : ''
    if (!name || name.length > 40) return NextResponse.json({ error: 'A court needs a name (40 letters at most).' }, { status: 400 })
    const { data: clash } = await admin.from('courts').select('id').eq('venue_slug', court.venue_slug).ilike('name', name).neq('id', court.id).limit(1)
    if ((clash ?? []).length) return NextResponse.json({ error: `${name} already exists at this club.` }, { status: 400 })
    update.name = name
  }
  if (b.isIndoor !== undefined) {
    if (typeof b.isIndoor !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    update.is_indoor = b.isIndoor
  }
  if (b.isActive !== undefined) {
    if (typeof b.isActive !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    if (b.isActive === false) {
      const today = new Date().toISOString().slice(0, 10)
      const { count } = await admin.from('bookings').select('id', { count: 'exact', head: true }).eq('court_id', court.id).gte('date', today).in('status', ['pending', 'confirmed'])
      if ((count ?? 0) > 0) return NextResponse.json({ error: `${court.name} has ${count} ${count === 1 ? 'game' : 'games'} coming up. Move or cancel them first, or block the times on the Board.` }, { status: 409 })
      const { count: left } = await admin.from('courts').select('id', { count: 'exact', head: true }).eq('venue_slug', court.venue_slug).eq('is_active', true).neq('id', court.id)
      if ((left ?? 0) === 0) return NextResponse.json({ error: 'A club needs at least one open court.' }, { status: 400 })
    }
    update.is_active = b.isActive
  }
  if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to save.' }, { status: 400 })
  const { error } = await admin.from('courts').update(update).eq('id', court.id)
  if (error) { console.error('Could not change court', court.id, error); return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 }) }
  return NextResponse.json({ ok: true })
}
