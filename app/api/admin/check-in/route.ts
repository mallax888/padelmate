import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'

// The desk taps "Arrived" on Today as players walk in (or takes it off again). Only a record of what happened:
// nothing is charged or refunded. A game marked as a no-show loses that mark once they're checked in.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only the club team can do this.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.bookingId !== 'string' || typeof b?.arrived !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const admin = createAdminClient() as any
  const { data: booking } = await admin.from('bookings').select('id, status, courts(venue_slug)').eq('id', b.bookingId).maybeSingle()
  if (!booking) return NextResponse.json({ error: 'We could not find that booking.' }, { status: 404 })
  const slug = (booking.courts as any)?.venue_slug
  if (!slug || !covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That booking is outside your club.' }, { status: 403 })
  if (booking.status !== 'confirmed' && booking.status !== 'pending') return NextResponse.json({ error: 'That booking was cancelled.' }, { status: 409 })
  const at = b.arrived ? new Date().toISOString() : null
  const { error } = await admin.from('bookings').update(b.arrived ? { checked_in_at: at, no_show_at: null } : { checked_in_at: null }).eq('id', b.bookingId)
  if (error) {
    const missing = error.code === '42703' || error.code === 'PGRST204' || /checked_in_at/i.test(String(error.message ?? ''))
    return NextResponse.json({ error: missing ? "Check-in isn't switched on yet. Run the 065 database change first." : 'Could not save. Please try again.' }, { status: missing ? 503 : 500 })
  }
  return NextResponse.json({ ok: true, at })
}
