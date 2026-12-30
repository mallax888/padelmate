import { askFriendsToPay } from '@/lib/share-requests-server'
import { NextResponse } from 'next/server'
import { createCheckout, paymentTarget } from '@/lib/club-payments'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { verifyAndCorrectBookingPrice } from '@/lib/booking-price'
import { currencyForRegion, formatPrice } from '@/lib/currency'
import { getVenue } from '@/lib/venues'
import { getAppUrl } from '@/lib/env'
import { bookerShareCents } from '@/lib/share-rules'
import { holdGift, releaseGiftHolds, settleGift } from '@/lib/gift-cards-server'
import { sendPaidBookingEmail } from '@/lib/booking-email'
import { syncClubs } from '@/lib/clubs-sync'

export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  try {
    const supabase = createServerClient()
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
    }
    const { bookingId, courtName, date, time, useGift, returnTo } = await request.json()
    // Find me a game sends players back to the game they just paid for; only that page is allowed.
    const back = typeof returnTo === 'string' && /^\/find-a-game\/match\/[0-9a-f-]{36}$/i.test(returnTo) ? returnTo : null

    const admin = createAdminClient()
    const verified = await verifyAndCorrectBookingPrice(admin, bookingId)
    if (!verified) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 })
    }
    if (verified.userId !== session.user.id) {
      return NextResponse.json({ error: 'Not your booking' }, { status: 403 })
    }
    // Without this, a retried/duplicate request (stalled redirect, refresh
    // mid-flow, double submit) could open a second Checkout Session for a
    // booking that's already been paid (by card or from the Padel Wallet), charging the card twice.
    if (verified.paid) {
      return NextResponse.json({ error: 'This booking has already been paid for.' }, { status: 400 })
    }
    if (verified.status === 'cancelled') {
      return NextResponse.json({ error: 'This booking has been cancelled.' }, { status: 400 })
    }

    const { data: booking } = await (admin as any).from('bookings').select('court_id, pay_by, payment_method').eq('id', bookingId).single()
    const { data: court } = booking ? await admin.from('courts').select('venue_slug').eq('id', booking.court_id).single() : { data: null }
    const region = court?.venue_slug ? getVenue(court.venue_slug).region : undefined
    const currency = currencyForRegion(region)

    // The number of shares the court fee is split into is derived from the
    // actual booking_splits rows already created for this booking, never
    // trusted from the client -- same principle as verifyAndCorrectBookingPrice
    // itself, and the same derivation pay-split already uses. Previously this
    // trusted a client-supplied splitCount, clamped only to "4 or 1" -- which
    // both allowed anyone to request a quarter-price charge with zero actual
    // split invitations behind it, and disagreed with what BookingFlow.tsx
    // showed the booker when 2 or 3 friends (not exactly 3) were invited.
    const { count: splitRowCount } = await admin
      .from('booking_splits')
      .select('id', { count: 'exact', head: true })
      .eq('booking_id', bookingId)
      .or('status.neq.paid,amount_nzd.gt.0')
    const safeSplitCount = (splitRowCount ?? 0) + 1

    const shareCents = bookerShareCents(verified.verifiedPrice, safeSplitCount)
    // Gift credit at this club comes off first (the player can switch it off). A week of a weekly regular is paid
    // by card only. Paying again without it gives back anything an earlier try held.
    const giftCents = useGift === true && court?.venue_slug && !booking?.pay_by && booking?.payment_method === 'card'
      ? await holdGift(admin, session.user.id, court.venue_slug, bookingId, shareCents)
      : (await releaseGiftHolds(admin, bookingId), 0)
    if (giftCents > 0 && giftCents >= shareCents) {
      // All of it paid with gift credit: no card payment at all.
      const { data: done } = await (admin as any).from('bookings').update({ payment_method: 'gift', gift_cents: giftCents })
        .eq('id', bookingId).is('stripe_payment_id', null).eq('status', 'confirmed').eq('payment_method', 'card').select('id').maybeSingle()
      if (!done) {
        await releaseGiftHolds(admin, bookingId)
        return NextResponse.json({ error: 'This booking can no longer be paid. Please book again.' }, { status: 409 })
      }
      await settleGift(admin, bookingId)
      await askFriendsToPay(admin, bookingId).catch(e => console.error('Could not ask friends to pay', bookingId, e))
      await sendPaidBookingEmail(admin, bookingId, getAppUrl(request), { cents: shareCents, note: 'paid from your Padel Wallet' })
      return NextResponse.json({ paid: true, url: back ? `${getAppUrl(request)}${back}?paid=1` : `${getAppUrl(request)}/mybookings?payment=success` })
    }
    const unitAmount = shareCents - giftCents
    const giftNote = giftCents > 0 ? ` · ${formatPrice(giftCents / 100, currency)} from your Padel Wallet` : ''
    const target = await paymentTarget(admin, court?.venue_slug, unitAmount)
    const checkoutSession = await createCheckout({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency,
            product_data: {
              name: `${courtName} — ${date}`,
              description: `${time} · Split between ${safeSplitCount} players${giftNote}`,
            },
            unit_amount: unitAmount,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: back ? `${getAppUrl(request)}${back}?paid=1` : `${getAppUrl(request)}/mybookings?payment=success`,
      cancel_url: back ? `${getAppUrl(request)}${back}` : `${getAppUrl(request)}/mybookings?open=${bookingId}`, // held for them, with Finish paying
      metadata: {
        bookingId,
        userId: session.user.id,
        splitCount: String(safeSplitCount),
        ...(giftCents > 0 ? { giftCents: String(giftCents) } : {}),
      },
    }, target)
    return NextResponse.json({ url: checkoutSession.url })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
