import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { venueClock } from '@/lib/today'
import { notifyWaitlistForSlot } from '@/lib/waitlist'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { afterMove, outsideHours, syncOpenPlay } from '@/lib/move-booking'
import { racketsForMove } from '@/lib/hire-server'

// Staff-side counterpart to /api/reschedule-booking: that route is
// member-facing, locked to the booking's own owner and a 24-hour notice
// window (a policy that exists to stop last-minute member changes, not one
// that should block a manager rearranging their own board). This route has
// neither restriction.
//
// Used by both the month view (drag to another day -- only newDate) and the
// day view (drag to another court/time cell -- newCourtId and/or
// newStartTime, same day). Whichever fields aren't provided keep the
// booking's current value; duration is always preserved, so only start_time
// moves and end_time is recomputed from it.
export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).single()
  if (!profile || !['staff', 'admin'].includes((profile as any).role)) {
    return NextResponse.json({ error: 'Not authorized' }, { status: 403 })
  }

  // quiet: the Board tells the players itself a few seconds later (./tell), so a move can be undone first.
  const { bookingId, newDate, newCourtId, newStartTime, quiet } = await request.json()
  if (!bookingId || (!newDate && !newCourtId && !newStartTime)) {
    return NextResponse.json({ error: 'Missing bookingId and at least one of newDate/newCourtId/newStartTime' }, { status: 400 })
  }

  const { data: current } = await supabase
    .from('bookings')
    .select('date, court_id, start_time, duration_minutes, status, courts(venue_slug)')
    .eq('id', bookingId)
    .maybeSingle()
  // Someone on a club's team can also read their own games at other clubs, so the club is checked as well.
  const caller = await loadTeamCaller()
  const slug = (current as any)?.courts?.venue_slug
  if (!current || !caller || !slug || !covers(caller.reach, { kind: 'club', venueSlug: slug })) {
    return NextResponse.json({ error: 'Booking not found or outside your venue' }, { status: 404 })
  }

  const finalDate = newDate ?? current.date
  // The club's own today: the server's clock is still on yesterday every New Zealand morning.
  if (finalDate < venueClock(slug, Date.now()).date) {
    return NextResponse.json({ error: 'Pick a date that has not already passed.' }, { status: 400 })
  }
  const finalCourtId = newCourtId ?? current.court_id
  const finalStartTime = newStartTime ? `${newStartTime.slice(0, 5)}:00` : current.start_time
  const admin = createAdminClient()
  if (newCourtId && newCourtId !== current.court_id) {
    const { data: court } = await admin.from('courts').select('venue_slug, name, is_active').eq('id', newCourtId).maybeSingle()
    if ((court as any)?.venue_slug !== slug) return NextResponse.json({ error: 'That court is at another club.' }, { status: 400 })
    if ((court as any)?.is_active === false) return NextResponse.json({ error: `${(court as any).name} is closed. Open it again first, or pick another court.` }, { status: 400 })
  }
  // Blocked time can sit anywhere; a game has to fit in opening hours.
  if (current.status !== 'blocked') {
    const closed = await outsideHours(admin, slug, finalDate, finalStartTime, current.duration_minutes)
    if (closed) return NextResponse.json({ error: closed }, { status: 400 })
  }
  const [h, m] = finalStartTime.slice(0, 5).split(':').map(Number)
  const endTotal = h * 60 + m + current.duration_minutes
  const finalEndTime = `${String(Math.floor(endTotal / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}:00`

  // Using the caller's own session client (not the service-role admin
  // client) means "Staff can manage all bookings" (see
  // 017_country_scoped_staff.sql) enforces the caller's own venue/country
  // scoping here, same as the admin cancel route.
  const { data: updated, error } = await supabase
    .from('bookings')
    .update({ date: finalDate, court_id: finalCourtId, start_time: finalStartTime, end_time: finalEndTime })
    .eq('id', bookingId)
    .neq('status', 'cancelled')
    .select('id')
    .maybeSingle()

  if (error) {
    if (error.code === '23P01' || error.code === '23505') {
      return NextResponse.json({ error: 'That slot already has a clashing booking on this court.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Could not reschedule — please try again.' }, { status: 500 })
  }
  if (!updated) {
    return NextResponse.json({ error: 'Booking not found, already cancelled, or outside your venue' }, { status: 400 })
  }

  // The club decides, so a move is never stopped for this; they are told to sort the rackets.
  const gear = current.status === 'blocked' ? null : await racketsForMove(admin, bookingId, slug, finalDate, Date.now()).catch(() => null)
  const racketsShort = gear && !gear.fits(h * 60 + m, current.duration_minutes) ? gear.rackets : 0

  if (quiet === true) {
    await syncOpenPlay(admin, bookingId)
    return NextResponse.json({ success: true, racketsShort })
  }

  // The time the booking left is free again: tell anyone waiting for it.
  await notifyWaitlistForSlot(admin, {
    courtId: current.court_id, date: current.date, startTime: current.start_time, durationMinutes: current.duration_minutes,
  })

  // The Play page follows, and the players are told.
  const told = await afterMove(admin, bookingId, { date: current.date, start: current.start_time, courtId: current.court_id }, session.user.id, true)

  return NextResponse.json({ success: true, told, racketsShort })
}
