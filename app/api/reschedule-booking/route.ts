import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { localDateStr } from '@/lib/utils'
import { hoursUntilBooking } from '@/lib/timezone'
import { notifyWaitlistForSlot } from '@/lib/waitlist'
import { loadRule } from '@/lib/cancellation-server'
import { hoursWord, isFree } from '@/lib/cancellation-rules'
import { rainFor, setChoice } from '@/lib/rain-server'
import { RAIN_FREE } from '@/lib/rain'
import { postUpdate } from '@/lib/chat-server'
import { fmtClock } from '@/lib/clock'
import { afterMove, outsideHours } from '@/lib/move-booking'

export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { bookingId, newDate, newStartTime, rain } = await request.json()
  if (!bookingId || !newDate || !newStartTime) {
    return NextResponse.json({ error: 'Missing bookingId, newDate or newStartTime' }, { status: 400 })
  }
  if (newDate < localDateStr()) {
    return NextResponse.json({ error: 'Pick a date that has not already passed.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: booking } = await admin
    .from('bookings')
    .select('id, court_id, date, start_time, end_time, duration_minutes, status, user_id, courts(name, type, venue_slug, is_indoor)')
    .eq('id', bookingId)
    .eq('user_id', session.user.id)
    .maybeSingle()

  if (!booking) {
    return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
  }
  if (booking.status !== 'confirmed') {
    return NextResponse.json({ error: 'Only confirmed bookings can be rescheduled.' }, { status: 400 })
  }

  // Against the court's own clock, not the server's -- read as UTC this sat
  // twelve hours out for NZ, letting reschedules through inside the very
  // window the check exists to close.
  const hoursUntil = hoursUntilBooking(
    booking.date,
    booking.start_time,
    (booking.courts as any)?.venue_slug,
  )
  const rule = await loadRule(createAdminClient(), (booking.courts as any)?.venue_slug)
  // Rain likely on an outdoor court: moving to a drier time is allowed whatever the notice (checked again here).
  const wet = rain === true ? await rainFor(booking as any) : null
  const rainMove = !!wet && wet.pct >= RAIN_FREE
  if (rain === true && !rainMove) {
    return NextResponse.json({ error: 'Rain is no longer likely for this game, so the usual rules apply.' }, { status: 400 })
  }
  if (!rainMove && !isFree(hoursUntil, rule)) {
    return NextResponse.json({ error: `Reschedule is only available more than ${hoursWord(rule.freeHours)} before your booking.` }, { status: 400 })
  }

  if (typeof newDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(newDate) || typeof newStartTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(newStartTime)) return NextResponse.json({ error: 'Pick a day and a start time.' }, { status: 400 })
  const slug = (booking.courts as any)?.venue_slug
  const closed = await outsideHours(admin, slug, newDate, newStartTime, booking.duration_minutes)
  if (closed) return NextResponse.json({ error: closed }, { status: 400 })
  if (hoursUntilBooking(newDate, newStartTime, slug) <= 0) return NextResponse.json({ error: 'That time has already gone. Pick a later one.' }, { status: 400 })

  const [h, m] = newStartTime.split(':').map(Number)
  const startTotal = h * 60 + m
  const endTotal = startTotal + booking.duration_minutes
  const newEndTime = `${String(Math.floor(endTotal / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}:00`

  const { data: updated, error } = await admin
    .from('bookings')
    .update({ date: newDate, start_time: `${newStartTime}:00`, end_time: newEndTime })
    .eq('id', bookingId)
    .eq('user_id', session.user.id)
    .select('id')
    .maybeSingle()

  if (error) {
    if (error.code === '23P01') {
      return NextResponse.json({ error: 'That slot is no longer available — pick another time.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Could not reschedule — please try again.' }, { status: 500 })
  }
  if (!updated) {
    return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
  }

  if (rainMove) {
    await setChoice(admin, bookingId, 'moved', wet!.pct).catch(() => {})
    await postUpdate(admin, bookingId, `🌤️ Moved to a drier time because of rain: ${newDate} at ${fmtClock(newStartTime)}`)
  }

  // The time they left is free again: tell anyone waiting for it.
  await notifyWaitlistForSlot(admin, {
    courtId: booking.court_id, date: booking.date, startTime: booking.start_time, durationMinutes: booking.duration_minutes,
  })

  // The Play page follows, and everyone else in the game is told (the rain message above already says it in the chat).
  await afterMove(admin, bookingId, { date: booking.date, start: booking.start_time, courtId: booking.court_id }, session.user.id, false, rainMove)

  return NextResponse.json({ success: true, newDate, newStartTime })
}
