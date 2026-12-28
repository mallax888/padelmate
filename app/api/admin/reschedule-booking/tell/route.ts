import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { afterMove } from '@/lib/move-booking'
import { notifyWaitlistForSlot } from '@/lib/waitlist'
import { TELL_AFTER_MS, type Spot } from '@/lib/spot'

export const maxDuration = 30
const spot = (x: any): x is Spot => typeof x?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && typeof x.start === 'string' && /^\d{2}:\d{2}/.test(x.start) && typeof x.courtId === 'string'

// The Board has just moved a game and gives the club a few seconds to undo it. This waits those seconds here, on the
// server, so the players are still told if the manager closes the app; if the game is no longer where it was put (undone,
// moved again or cancelled), nobody hears anything.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller || (caller.role !== 'admin' && caller.role !== 'staff')) return NextResponse.json({ error: 'Only the club team can do this.' }, { status: 403 })
  const { bookingId, was, to } = await request.json().catch(() => ({}))
  if (typeof bookingId !== 'string' || !spot(was) || !spot(to)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const admin = createAdminClient() as any
  const { data: courts } = await admin.from('courts').select('id, venue_slug').in('id', [was.courtId, to.courtId])
  const slug = (id: string) => (courts ?? []).find((c: any) => c.id === id)?.venue_slug
  if (!slug(to.courtId) || slug(to.courtId) !== slug(was.courtId) || !covers(caller.reach, { kind: 'club', venueSlug: slug(to.courtId) })) return NextResponse.json({ error: 'That booking is outside your club.' }, { status: 403 })

  await new Promise(r => setTimeout(r, TELL_AFTER_MS))
  const { data: b } = await admin.from('bookings').select('court_id, date, start_time, duration_minutes, status').eq('id', bookingId).maybeSingle()
  if (!b || b.status === 'cancelled' || b.court_id !== to.courtId || b.date !== to.date || b.start_time.slice(0, 5) !== to.start.slice(0, 5)) return NextResponse.json({ told: 0, undone: true })
  // The time it left is free again: tell anyone waiting for it.
  await notifyWaitlistForSlot(admin, { courtId: was.courtId, date: was.date, startTime: was.start.length === 5 ? `${was.start}:00` : was.start, durationMinutes: b.duration_minutes })
  return NextResponse.json({ told: await afterMove(admin, bookingId, was, caller.id, true) })
}
