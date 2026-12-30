import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { applyCancellationRefund } from '@/lib/cancellation'
import { notifyWaitlistForBookings } from '@/lib/waitlist'
import { postUpdate } from '@/lib/chat-server'
import { hoursUntilBooking } from '@/lib/timezone'

export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  // moneyTo: when it all comes back, the player says whether to their card or to their Padel Wallet.
  const { bookingId, moneyTo } = await request.json()
  const admin = createAdminClient()

  // Once it has started it can't be cancelled, or a game that was played would give half the money back.
  const { data: found } = await admin.from('bookings').select('date, start_time, courts(venue_slug)').eq('id', bookingId).eq('user_id', session.user.id).maybeSingle()
  if (found && hoursUntilBooking(found.date, found.start_time, (found as any).courts?.venue_slug) <= 0) {
    return NextResponse.json({ error: 'This game has already started, so it can\u2019t be cancelled. Please talk to the club.' }, { status: 400 })
  }

  // A league match belongs to all four of them, and the table counts on it.
  const { data: league } = await (admin as any).from('league_matches').select('league_id').eq('booking_id', bookingId).maybeSingle()
  if (found && league) {
    return NextResponse.json({ error: 'This is a league match, so one player can\u2019t cancel it for everyone. Can\u2019t make it? Send someone in your place from the league\u2019s page, or ask the club.' }, { status: 400 })
  }

  // .neq('status','cancelled') is the guard against double-processing: a
  // second cancel request (double click, retry, two open tabs) finds no row
  // still in a cancellable state and matches nothing, instead of silently
  // re-running the refund/credit-award branches below a second time.
  const { data: booking } = await admin
    .from('bookings')
    .update({ status: 'cancelled' })
    .eq('id', bookingId)
    .eq('user_id', session.user.id)
    .neq('status', 'cancelled')
    .select('id, user_id, court_id, date, start_time, price_nzd, stripe_payment_id, payment_method')
    .maybeSingle()

  if (!booking) {
    return NextResponse.json({ error: 'Booking already cancelled or not found' }, { status: 400 })
  }

  const result = await applyCancellationRefund(admin, booking, { toWallet: moneyTo === 'wallet' })
  // The court is free again: tell anyone waiting for that time. Best effort.
  await notifyWaitlistForBookings(admin, [booking.id])
  await postUpdate(admin, booking.id, 'This game was cancelled')
  return NextResponse.json({ success: true, ...result })
}
