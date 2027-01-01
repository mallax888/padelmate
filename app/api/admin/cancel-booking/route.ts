import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { applyCancellationRefund } from '@/lib/cancellation'
import { notifyWaitlistForBookings } from '@/lib/waitlist'
import { tell } from '@/lib/tell'
import { walkInName } from '@/lib/walk-in'
import { formatDate } from '@/lib/utils'
import { fmtClock } from '@/lib/clock'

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

  const { bookingId } = await request.json()

  // Using the caller's own session client (not the service-role admin
  // client) for this update means "Staff can manage all bookings" (see
  // 017_country_scoped_staff.sql) enforces the caller's own venue/country
  // scoping right here -- a manager scoped to one venue or country simply
  // matches zero rows for a booking outside it, exactly as if they'd tried
  // the same update from the Supabase dashboard. No need to re-derive that
  // scoping logic in this route.
  const { data: booking } = await supabase
    .from('bookings')
    .update({ status: 'cancelled' })
    .eq('id', bookingId)
    .neq('status', 'cancelled')
    .select('id, user_id, court_id, date, start_time, price_nzd, stripe_payment_id, payment_method, notes, courts(name)')
    .maybeSingle()

  if (!booking) {
    return NextResponse.json({ error: 'Booking not found, already cancelled, or outside your venue' }, { status: 400 })
  }

  // The refund itself needs the service-role client (crediting another
  // user's balance and calling Stripe aren't things RLS lets a staff
  // session do directly).
  const admin = createAdminClient()
  // byStaff: the club is cancelling, for the club's own reasons, so nobody
  // pays the late-notice penalty -- see the policy in lib/cancellation.ts.
  const result = await applyCancellationRefund(admin, booking, { byStaff: true })
  // The person who booked hears about it, not only their friends (lib/cancellation.ts tells those). A walk-in is held in
  // the name of whoever took it at the desk, so there is nobody to tell.
  if (booking.user_id && booking.user_id !== session.user.id && !walkInName((booking as any).notes)) {
    const money = (booking.payment_method as string) === 'counter' ? 'If you paid at the club, ask at the desk for your money back.' : !result.isPaid ? 'There\u2019s nothing to pay.' : result.refundFailed ? 'Your refund didn\u2019t go through by itself, so the club will sort it out with you.' : 'You\u2019re being refunded in full.'
    await tell(admin, booking.user_id, { type: 'booking_cancelled', url: '/mybookings', title: 'Game cancelled', body: `The club cancelled your game on ${formatDate(booking.date)} at ${fmtClock(booking.start_time)} (${(booking as any).courts?.name ?? 'your court'}). ${money}` })
  }
  // The court is free again: tell anyone waiting for that time. Best effort.
  await notifyWaitlistForBookings(admin, [booking.id])
  return NextResponse.json({ success: true, ...result })
}
