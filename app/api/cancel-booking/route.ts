import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { applyCancellationRefund } from '@/lib/cancellation'
import { notifyWaitlistForBookings } from '@/lib/waitlist'
import { postUpdate } from '@/lib/chat-server'

export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  // moneyTo: when it all comes back, the player says whether to their card or to their Padel Wallet.
  const { bookingId, moneyTo } = await request.json()
  const admin = createAdminClient()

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
