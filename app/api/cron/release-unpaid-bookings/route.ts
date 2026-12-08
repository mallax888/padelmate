import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { applyCancellationRefund } from '@/lib/cancellation'
import { reportMoneyIssue } from '@/lib/report'
import { notifyWaitlistForBookings } from '@/lib/waitlist'
import { columnMissing, releaseOverdueRegularWeeks, sendRegularReminders } from '@/lib/regulars'
import { processShareDeadlines } from '@/lib/shares'
import { sendDueGiftCards } from '@/lib/gift-cards-server'
import { getAppUrl } from '@/lib/env'

const HOLD_MINUTES = 20

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    // Distinct from a bad caller: this deployment was never given the
    // secret, so every cron trigger would otherwise silently 401 forever
    // with nothing in the logs pointing at why.
    console.error('CRON_SECRET is not set on this deployment — the cleanup cron cannot run')
    return NextResponse.json({ error: 'Server misconfigured: CRON_SECRET is not set' }, { status: 500 })
  }
  const auth = request.headers.get('authorization')
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createAdminClient()
  const cutoff = new Date(Date.now() - HOLD_MINUTES * 60 * 1000).toISOString()

  // A booking is "confirmed" the instant it's created, before the user has
  // actually paid on the Stripe checkout page they're redirected to — that
  // holds the slot against double-booking while they pay. If stripe_payment_id
  // is still null this long after creation, they never completed checkout, so
  // release the slot rather than leave it permanently blocked and unpaid.
  //
  // Held weeks of a weekly regular have a pay_by instead (48 hours before play):
  // they are reminded and released on that clock below, not this one.
  const findStale = (skipHeldWeeks: boolean) => {
    let q = supabase
      .from('bookings')
      .select('id, user_id, court_id, date, start_time, price_nzd, stripe_payment_id, payment_method')
      .eq('status', 'confirmed')
      .eq('payment_method', 'card')
      .is('stripe_payment_id', null)
      // Made over 20 minutes ago, or "made in the future": a time the browser sent (before database change 062
      // stamped the real one) must not hold a court for free.
      .or(`created_at.lt.${cutoff},created_at.gt.${new Date(Date.now() + 5 * 60 * 1000).toISOString()}`)
    if (skipHeldWeeks) q = (q as any).is('pay_by', null)
    return q
  }
  let { data: staleBookings, error: findError } = await findStale(true)
  // A deployment that hasn't run the regulars database change has no pay_by column.
  if (columnMissing(findError)) ({ data: staleBookings, error: findError } = await findStale(false))

  if (findError) {
    return NextResponse.json({ error: findError.message }, { status: 500 })
  }

  // Weekly regulars: remind about weeks coming up, release the ones past their
  // pay-by. Best effort and independent of the 20-minute rule above.
  let regulars = { released: 0, reminded: 0 }
  try {
    regulars = { released: await releaseOverdueRegularWeeks(supabase), reminded: await sendRegularReminders(supabase) }
  } catch (err) {
    console.error('Regular weeks step failed:', err)
  }

  // Unpaid shares: ask the booker to cover once the deadline passes, and release
  // the court if they don't in time.
  let shares = { asked: 0, released: 0 }
  try {
    shares = await processShareDeadlines(supabase)
  } catch (err) {
    console.error('Share deadline step failed:', err)
  }

  // Gift cards whose day has come (the gift card job does this too; this catches any it missed).
  let giftsSent = 0
  try { giftsSent = await sendDueGiftCards(supabase, getAppUrl(request)) } catch (err) { console.error('Gift card step failed:', err) }

  if (!staleBookings || staleBookings.length === 0) {
    return NextResponse.json({ released: 0, regulars, shares, giftsSent })
  }

  const bookingIds = staleBookings.map(b => b.id)

  const { data: cancelled, error: cancelError } = await supabase
    .from('bookings')
    .update({ status: 'cancelled' })
    .in('id', bookingIds)
    .select('id')
  if (cancelError) {
    console.error('Failed to release stale bookings:', cancelError)
    return NextResponse.json({ error: cancelError.message }, { status: 500 })
  }

  // The booker never paid, but their friends may well have: a split invite
  // goes out the moment the booking is created, and someone can pay their
  // share inside the 20-minute hold. Releasing the slot without giving that
  // money back left the club holding it for a court nobody plays on.
  //
  // applyCancellationRefund is the one place that knows how to unwind a
  // booking's money, and it does the right thing here without special-casing:
  // the booker's own branch is skipped (stripe_payment_id is null -- that's
  // what makes the booking stale in the first place), paid shares are
  // refunded to the card, and unpaid requests are withdrawn so they can't be
  // paid against a released court.
  let sharesRefunded = 0
  for (const booking of staleBookings) {
    try {
      const result = await applyCancellationRefund(supabase, booking, { byStaff: true })
      sharesRefunded += result.splitsRefunded
      if (result.refundFailed) {
        reportMoneyIssue('Refund failed while releasing an abandoned booking', { bookingId: booking.id })
      }
    } catch (err) {
      // One booking's refund blowing up shouldn't strand the rest -- the
      // slots are already released, which is this cron's main job. It does
      // mean somebody's share may not have come back though, and this runs
      // unattended every 15 minutes, so it must not fail quietly.
      reportMoneyIssue('Could not unwind payments for a released booking', {
        bookingId: booking.id,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
  const { error: matchError } = await supabase.from('open_matches').update({ status: 'cancelled' }).in('booking_id', bookingIds).eq('status', 'open')
  if (matchError) {
    console.error('Failed to cancel open_matches for released bookings:', matchError)
  }

  // The released courts are free again: tell anyone waiting for those times.
  await notifyWaitlistForBookings(supabase, (cancelled ?? []).map(b => b.id))

  return NextResponse.json({
    released: cancelled?.length ?? 0,
    regulars,
    shares,
    sharesRefunded,
    giftsSent,
    bookingIds: (cancelled ?? []).map(b => b.id),
  })
}
