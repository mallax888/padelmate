import { withLink } from '@/lib/notify-links'
import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { applyCancellationRefund } from '@/lib/cancellation'
import { notifyWaitlistForBookings } from '@/lib/waitlist'
import { postUpdate } from '@/lib/chat-server'
import { RAIN_FREE } from '@/lib/rain'
import { RAIN_BOOKING_COLS, freeIndoorCourt, gamePeople, rainFor, rainRefundOn, setChoice, type RainBooking } from '@/lib/rain-server'

// The booker's answer to a rain alert: keep the game, move it to a free indoor court, or cancel with a full refund.
// Rain is checked again here, so these only work while rain really is likely for an outdoor game.
export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const { bookingId, action } = await request.json().catch(() => ({}))
  if (typeof bookingId !== 'string' || !['keep', 'indoor', 'cancel'].includes(action)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: b } = await admin.from('bookings').select(RAIN_BOOKING_COLS).eq('id', bookingId).maybeSingle()
  if (!b || b.status !== 'confirmed') return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
  if (b.user_id !== session.user.id) return NextResponse.json({ error: 'Only the person who booked can change this game.' }, { status: 403 })
  const booking = b as RainBooking
  if (booking.courts?.is_indoor !== false) return NextResponse.json({ error: 'This game is on an indoor court.' }, { status: 400 })

  const wet = await rainFor(booking)
  if (action === 'keep') {
    await setChoice(admin, booking.id, 'keep', wet?.pct ?? 0)
    return NextResponse.json({ ok: true })
  }
  if (!wet || wet.pct < RAIN_FREE) return NextResponse.json({ error: 'Rain is no longer likely for this game, so the usual rules apply.' }, { status: 400 })

  if (action === 'indoor') {
    const court = await freeIndoorCourt(admin, booking)
    if (!court) return NextResponse.json({ error: 'No indoor court is free at that time any more.' }, { status: 409 })
    const { data: moved, error } = await admin.from('bookings').update({ court_id: court.id }).eq('id', booking.id).eq('court_id', booking.court_id).eq('status', 'confirmed').select('id')
    if (error) return NextResponse.json({ error: error.code === '23P01' || error.code === '23505' ? 'That indoor court was just taken. Try again.' : 'Could not move the game. Please try again.' }, { status: 409 })
    if (!moved?.length) return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    await setChoice(admin, booking.id, 'indoor', wet.pct)
    const people = (await gamePeople(admin, booking)).filter(id => id !== session.user.id)
    if (people.length) await admin.from('notifications').insert(people.map(user_id => ({ user_id, type: withLink('booking_moved_indoors', `/mybookings?open=${booking.id}`), message: `Rain was likely, so your padel game moved indoors to ${court.name} (same time).` })))
    await postUpdate(admin, booking.id, `🏠 Moved indoors to ${court.name} because of rain. Same time, same price.`)
    return NextResponse.json({ ok: true, court: court.name })
  }

  // Cancel with a full refund, if the club refunds rain cancellations.
  if ((await rainRefundOn(admin, booking.courts?.venue_slug)) === false) return NextResponse.json({ error: "This club's usual cancellation rules apply to rain." }, { status: 400 })
  const { data: cancelled } = await admin.from('bookings').update({ status: 'cancelled' }).eq('id', booking.id).eq('user_id', session.user.id).neq('status', 'cancelled')
    .select('id, user_id, court_id, date, start_time, price_nzd, stripe_payment_id, payment_method').maybeSingle()
  if (!cancelled) return NextResponse.json({ error: 'Booking already cancelled or not found' }, { status: 400 })
  const result = await applyCancellationRefund(admin, cancelled, { rain: true })
  await setChoice(admin, booking.id, 'cancelled', wet.pct)
  await notifyWaitlistForBookings(admin, [booking.id])
  await postUpdate(admin, booking.id, '🌧️ Cancelled because of rain. Everyone is refunded in full.')
  return NextResponse.json({ ok: true, ...result })
}
