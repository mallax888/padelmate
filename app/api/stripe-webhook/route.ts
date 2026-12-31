import { askFriendsToPay } from '@/lib/share-requests-server'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { withLink } from '@/lib/notify-links'
import { loadBookingRule } from '@/lib/cancellation-server'
import { afterText, freeUntilLine } from '@/lib/cancellation-rules'
import { NextResponse } from 'next/server'
import { stripe } from '@/lib/stripe'
import { createAdminClient } from '@/lib/supabase-admin'
import { sendBookingConfirmationEmail } from '@/lib/emails'
import { paidWords } from '@/lib/booking-email'
import { formatDate } from '@/lib/utils'
import { currencyForRegion, formatPrice, type CurrencyCode } from '@/lib/currency'
import { getVenue } from '@/lib/venues'
import { getAppUrl } from '@/lib/env'
import { getActiveSpecialsForVenueDate } from '@/lib/specials'
import { syncReceiveMoneyToXero } from '@/lib/xero'
import { refundIntent, refundPartial } from '@/lib/cancellation'
import { applyCoverPayment } from '@/lib/shares'
import { bookerShareCents } from '@/lib/share-rules'
import { reportMoneyIssue } from '@/lib/report'
import { postUpdate } from '@/lib/chat-server'
import { markEntryPaid } from '@/lib/leagues-server'
import { markTournamentEntryPaid } from '@/lib/tournament-signup-server'
import { recordConnectPayment } from '@/lib/club-payments'
import { decodeParts, weeksPhrase } from '@/lib/regular-pay'
import { giftDue, markGiftPaid, sendGiftCard, settleGift } from '@/lib/gift-cards-server'
import { syncClubs } from '@/lib/clubs-sync'
import { settleGame } from '@/lib/find-game-server'
import { markHirePaid } from '@/lib/hire-server'
import { claimPaidSeat } from '@/lib/first-come-server'
import { finishPaidChange } from '@/lib/change-booking'
import { addCredit, tellWallet } from '@/lib/wallet-server'
import { buyPlan } from '@/lib/club-plans'

export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const body = await request.text()
  const sig = request.headers.get('stripe-signature')!
  // Two endpoints point here: PadelTech's own account, and (once Connect is switched on) the
  // clubs' connected accounts. Each has its own signing secret. An event is only treated as a
  // club's if it verified against the connected-accounts secret.
  let event: any
  let viaConnect = false
  let lastError = 'No webhook secret is set'
  const secrets: [string | undefined, boolean][] = [[process.env.STRIPE_WEBHOOK_SECRET, false], [process.env.STRIPE_CONNECT_WEBHOOK_SECRET, true]]
  for (const [secret, isConnect] of secrets) {
    if (!secret) continue
    try { event = stripe.webhooks.constructEvent(body, sig, secret); viaConnect = isConnect; break } catch (err: any) { lastError = err.message }
  }
  if (!event) return NextResponse.json({ error: `Webhook Error: ${lastError}` }, { status: 400 })

  if (viaConnect && event.type === 'account.updated') {
    const a = event.data.object as any
    const admin = createAdminClient() as any
    await admin.from('club_stripe_accounts').update({
      details_submitted: !!a.details_submitted, charges_enabled: !!a.charges_enabled, payouts_enabled: !!a.payouts_enabled,
      requirements_due: a.requirements?.currently_due ?? [], updated_at: new Date().toISOString(),
    }).eq('stripe_account_id', a.id)
    return NextResponse.json({ received: true })
  }
  // Nothing else from a connected account is ours to act on except a completed checkout.
  if (viaConnect && event.type !== 'checkout.session.completed') return NextResponse.json({ received: true })
  // A payment that went to a club's own account: note where it went (and the fees) first, so
  // anything below that has to refund it knows which account to refund from.
  if (viaConnect && event.account) {
    await recordConnectPayment(createAdminClient(), event.account, event.data.object as any)
  }
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as any
    const { bookingId, userId, splitId, type, sessions, tier } = session.metadata
    const supabase = createAdminClient()
    const appUrl = getAppUrl(request)
    // Every branch below represents real cash landing in the bank via
    // Stripe (as opposed to a booking paid with existing credits/membership
    // allowance, which is just an internal balance drawdown -- that revenue
    // was already recorded here at the point the credits/membership were
    // originally purchased). session.amount_total is Stripe's own record of
    // what was actually charged, in cents.
    const amountPaid = typeof session.amount_total === 'number' ? session.amount_total / 100 : 0
    // The currency Stripe actually charged, carried through to Xero. It used
    // to be assumed NZD, so a R490 payment was written into the books as the
    // number 490 against a New Zealand dollar account.
    const paidCurrency = (session.currency ?? 'nzd') as CurrencyCode

    if (type === 'membership' && userId && tier) {
      // Once per payment, however often Stripe tells us; a second payment for the same plan goes back (lib/club-plans.ts).
      const bought = await buyPlan(supabase, { userId, tier, sessionId: session.id })
      if (bought === 'done') return NextResponse.json({ received: true })
      if (bought === 'twice') {
        const back = session.payment_intent ? await refundIntent(session.payment_intent, session.id) : false, money = formatPrice(amountPaid, paidCurrency)
        await supabase.from('notifications').insert({ user_id: userId, type: 'refund:/membership', message: `Your plan was already paid for, so your second payment ${back ? `of ${money} is being refunded to your card.` : `needs to come back to you. We're refunding your ${money} and will be in touch.`}` })
        return NextResponse.json({ received: true })
      }
      // membership_subscriptions previously just sat there unused -- the
      // tier flag on profiles never expired on its own, so a one-time "1
      // month" payment silently granted the discount forever. Recording a
      // real started_at/ends_at here is what the expiry cron (see
      // /api/cron/expire-memberships) checks to actually lapse it after a
      // month, same as any other subscription.
      const { data: member } = await supabase.from('profiles').select('full_name, nickname').eq('id', userId).single()
      await syncReceiveMoneyToXero(supabase, appUrl, {
        amount: amountPaid,
        currency: paidCurrency,
        description: `Membership — ${tier}`,
        reference: `Membership ${session.id}`,
        contactName: member?.nickname ?? member?.full_name,
        idempotencyKey: session.id,
      })
    } else if (type === 'credit_pack' && userId) {
      // Stripe can redeliver this event (timeout, 5xx, etc). stripe_session_id
      // is unique, so a retry's insert is ignored instead of applying the
      // credits twice — only add the balance when a row was actually inserted.
      const { data: inserted } = await supabase
        .from('credit_transactions')
        .upsert({
          user_id: userId,
          amount: parseInt(sessions, 10),
          type: 'purchase',
          description: `Purchased ${sessions}-session pack`,
          stripe_session_id: session.id,
        }, { onConflict: 'stripe_session_id', ignoreDuplicates: true })
        .select()
      if (inserted && inserted.length > 0) {
        // An atomic DB-side increment, not select-then-update -- two credit
        // purchases landing close together for the same user would otherwise
        // race and one increment could get silently lost.
        await supabase.rpc('increment_credits', { p_user_id: userId, p_amount: parseInt(sessions, 10) })
        const { data: buyer } = await supabase.from('profiles').select('full_name, nickname').eq('id', userId).single()
        await syncReceiveMoneyToXero(supabase, appUrl, {
          amount: amountPaid,
          currency: paidCurrency,
          description: `${sessions}-session credit pack`,
          reference: `Credit pack ${session.id}`,
          contactName: buyer?.nickname ?? buyer?.full_name,
          idempotencyKey: session.id,
        })
      }
    } else if (type === 'regular_prepay' && userId && session.metadata.regularId) {
      // One payment covering several weeks of a regular (see /api/regulars/pay-all).
      // Each week takes its own slice, so a skipped week can be refunded by itself.
      // A week that was let go or already paid in the meantime gets its slice back.
      const slices = decodeParts(session.metadata)
      let paid = 0
      let gaveBack = 0
      for (const slice of slices) {
        const { data: week } = await supabase.from('bookings').update({
          payment_method: 'card', stripe_payment_id: session.payment_intent, paid_cents: slice.cents,
        } as any).eq('id', slice.bookingId).eq('user_id', userId).is('stripe_payment_id', null).eq('payment_method', 'card').eq('status', 'confirmed').select('id').maybeSingle()
        if (week) { paid++; continue }
        const { data: current } = await supabase.from('bookings').select('stripe_payment_id').eq('id', slice.bookingId).maybeSingle()
        // Already carries this very payment: a retried delivery, nothing to do.
        if (current?.stripe_payment_id === session.payment_intent) continue
        if (session.payment_intent && await refundPartial(session.payment_intent, slice.cents, `prepay-${session.id}-${slice.bookingId}`)) gaveBack++
        else reportMoneyIssue('A prepaid week could not be paid or refunded', { bookingId: slice.bookingId, paymentIntent: session.payment_intent, cents: slice.cents })
      }
      if (paid > 0 || gaveBack > 0) {
        const { data: member } = await supabase.from('profiles').select('full_name, nickname').eq('id', userId).maybeSingle()
        const paidCents = slices.reduce((sum, s) => sum + s.cents, 0)
        try {
          await supabase.from('notifications').insert({
            user_id: userId, type: 'regular_paid',
            message: `Your weekly game is paid for ${weeksPhrase(paid)} (${formatPrice(paidCents / 100, paidCurrency)}). ${gaveBack > 0 ? `${weeksPhrase(gaveBack)} could not be kept, so that part was refunded. ` : ''}Cancel any week in time and it is refunded to your card.`,
          })
        } catch (err) { console.error('Failed to notify of a prepaid regular:', err) }
        if (paid > 0) await syncReceiveMoneyToXero(supabase, appUrl, {
          amount: amountPaid, currency: paidCurrency, description: `Weekly regular, ${weeksPhrase(paid)} paid in advance`,
          reference: `Regular ${session.id}`, contactName: member?.nickname ?? member?.full_name, idempotencyKey: session.id,
        })
      }
    } else if (type === 'split_payment' && splitId) {
      // Only the first delivery of a retried event actually matches
      // status='pending' and flips it — a retry is a no-op, no duplicate
      // "paid their share" notification.
      const { data: split } = await supabase
        .from('booking_splits')
        .update({ status: 'paid', stripe_payment_id: session.payment_intent })
        .eq('id', splitId)
        .eq('status', 'pending')
        .select('invited_by, booking_id, amount_nzd, profiles!booking_splits_user_id_fkey(full_name, nickname), bookings(date, start_time)')
        .maybeSingle()
      if (split) {
        const payerName = split.profiles?.nickname ?? split.profiles?.full_name ?? 'Someone'
        await postUpdate(supabase, (split as any).booking_id, `${payerName.split(' ')[0]} paid their share ✓`)
        // The game moved to a cheaper time while they were paying: the difference goes back.
        const overCents = (Number(session.amount_total) || 0) - Math.round(Number(split.amount_nzd) * 100)
        if (overCents >= 50 && session.payment_intent && userId && await refundPartial(session.payment_intent, overCents, `over-${session.id}`)) {
          await supabase.from('notifications').insert({ user_id: userId, type: 'refund:/mybookings', message: `Your game got cheaper while you were paying, so ${formatPrice(overCents / 100, paidCurrency)} is going back to your card.` })
        }
        // Find me a game: the last share in turns a found game into "Game on".
        await settleGame(supabase, (split as any).booking_id).catch(() => null)
        const { error: notifyError } = await supabase.from('notifications').insert({
          user_id: split.invited_by,
          type: withLink('split_paid', `/mybookings?open=${(split as any).booking_id}`),
          // paidCurrency is what Stripe actually charged, so the message
          // can't disagree with the payment behind it. A bare '$' told a
          // Johannesburg organiser their mate had paid "$37" for a share
          // that went through as R37.
          message: payerName + ' paid their share of '
            + formatPrice(split.amount_nzd, paidCurrency)
            + ((split as any).bookings ? ` for ${formatDate((split as any).bookings.date)} at ${fmtClock((split as any).bookings.start_time)}.` : '.'),
        })
        if (notifyError) {
          console.error('Failed to notify', split.invited_by, 'of split payment:', notifyError)
        }
        await syncReceiveMoneyToXero(supabase, appUrl, {
          amount: amountPaid,
          currency: paidCurrency,
          description: 'Booking split payment',
          reference: `Split payment ${session.id}`,
          contactName: payerName,
          idempotencyKey: session.id,
        })
      } else if (session.payment_intent) {
        // Nothing flipped. A retry of a share already paid with this payment is fine; but a
        // Stripe page opened before the game was cancelled can still be paid for up to a day,
        // and that money has to go straight back.
        const { data: row } = await supabase
          .from('booking_splits')
          .select('status, stripe_payment_id, user_id, booking_id, bookings(status)')
          .eq('id', splitId)
          .maybeSingle()
        // Only the payment that is on the share stays. Any other one goes back: the game or the share was cancelled, or
        // the share was already paid (two payment pages open at once) or covered by the booker.
        if (row?.stripe_payment_id !== session.payment_intent) {
          const back = await refundIntent(String(session.payment_intent), String(row?.booking_id ?? splitId))
          const paidAlready = row?.status === 'paid' && (row as any).bookings?.status !== 'cancelled'
          const why = paidAlready ? 'Your share of that game was already paid' : 'That game was cancelled before your payment went through'
          const money = formatPrice(amountPaid, paidCurrency), who = row?.user_id ?? userId
          if (who) await supabase.from('notifications').insert({
            user_id: who,
            type: paidAlready ? 'refund:/mybookings' : 'booking_cancelled:/mybookings',
            message: back ? `${why}, so your ${money} is being refunded to your card.` : `${why}. We're refunding your ${money} and will be in touch.`,
          })
        }
      }
    } else if (type === 'cover_shares' && bookingId && userId) {
      // The booker paying for shares their friends didn't (see lib/shares.ts).
      // Retried deliveries and a friend paying in the meantime are handled there.
      const perShareCents = Number(session.metadata.perShareCents) || 0
      const result = await applyCoverPayment(supabase, {
        bookingId, userId,
        splitIds: String(session.metadata.splitIds ?? '').split(',').filter(Boolean),
        paymentIntent: session.payment_intent, sessionId: session.id, perShareCents,
      }, refundPartial)
      if (result.covered.length > 0) {
        const { data: booker } = await supabase.from('profiles').select('full_name, nickname').eq('id', userId).maybeSingle()
        const bookerName = booker?.nickname ?? booker?.full_name ?? 'Someone'
        const keptAmount = perShareCents > 0 ? (result.covered.length * perShareCents) / 100 : amountPaid
        try {
          await supabase.from('notifications').insert({
            user_id: userId, type: withLink('share_covered', `/mybookings?open=${bookingId}`),
            message: `You covered ${result.covered.length === 1 ? 'a share' : `${result.covered.length} shares`} (${formatPrice(keptAmount, paidCurrency)}). The court is yours.`,
          })
          const { data: friends } = await supabase.from('booking_splits').select('user_id').in('id', result.covered)
          const friendRows = ((friends ?? []) as any[]).filter(f => f.user_id).map(f => ({ user_id: f.user_id, type: withLink('share_covered', `/mybookings?open=${bookingId}`), message: `${bookerName} covered your share of the court, so you're all set.` }))
          if (friendRows.length > 0) await supabase.from('notifications').insert(friendRows)
        } catch (err) {
          console.error('Failed to notify of covered shares:', err)
        }
        await syncReceiveMoneyToXero(supabase, appUrl, {
          amount: keptAmount, currency: paidCurrency, description: 'Booking split payment (covered by booker)',
          reference: `Cover payment ${session.id}`, contactName: bookerName, idempotencyKey: session.id,
        })
      }
    } else if (type === 'league_entry' && session.metadata.leagueTeamId) {
      // A league entry fee: the pair is in. Only the first delivery finds it unpaid.
      await markEntryPaid(supabase, session.metadata.leagueTeamId, session.payment_intent ?? null)
    } else if (type === 'first_come' && session.metadata.splitId && session.metadata.bookingId && userId) {
      // First come, first serve: the payment takes the spot (or is refunded if the game filled up meanwhile).
      const r = await claimPaidSeat(supabase, { splitId: session.metadata.splitId, bookingId: session.metadata.bookingId, userId, paymentIntent: session.payment_intent ?? null, amount: amountPaid, currency: paidCurrency })
      if (r.joined) await syncReceiveMoneyToXero(supabase, appUrl, { amount: amountPaid, currency: paidCurrency, description: 'First come, first serve spot', reference: `Spot ${session.id}`, contactName: r.payerName, idempotencyKey: session.id })
    } else if (type === 'hire' && session.metadata.hireId) {
      // Racket and ball hire: ready at the desk (or straight back, if the game was cancelled while they paid).
      await markHirePaid(supabase, session.metadata.hireId, session.payment_intent ?? null)
    } else if (type === 'tournament_entry' && session.metadata.entryId) {
      // A tournament entry fee: the player is in (or refunded, if the spot went while they paid). First delivery only.
      await markTournamentEntryPaid(supabase, session.metadata.entryId, session.payment_intent ?? null)
    } else if (type === 'booking_change' && session.metadata.changeId) {
      // The difference for a dearer time is paid: the booking moves now (or it is refunded, if that time has gone).
      const r = await finishPaidChange(supabase, session.metadata.changeId, session.payment_intent ?? null)
      if (r?.done) await syncReceiveMoneyToXero(supabase, appUrl, { amount: amountPaid, currency: paidCurrency, description: `${r.courtName} booking changed`, reference: `Change ${session.id}`, contactName: undefined, idempotencyKey: session.id })
    } else if (type === 'wallet_pack' && userId && session.metadata.venueSlug) {
      // A pack: the credit goes into their wallet, once however often this is delivered.
      const { data: already } = await (supabase as any).from('gift_cards').select('id').eq('stripe_session_id', session.id).limit(1)
      const credit = Number(session.metadata.creditCents) || 0
      if (!already?.length) {
        const ok = await addCredit(supabase, { userId, venueSlug: session.metadata.venueSlug, cents: credit, source: 'pack', paidCents: session.amount_total ?? 0, stripePaymentId: session.payment_intent ?? null, sessionId: session.id })
        if (ok) {
          await tellWallet(supabase, userId, 'Your pack is ready', `${formatPrice(credit / 100, paidCurrency)} to play with at ${getVenue(session.metadata.venueSlug).name}. It comes off your next booking by itself.`)
          await syncReceiveMoneyToXero(supabase, appUrl, { amount: amountPaid, currency: paidCurrency, description: 'Padel Wallet pack', reference: `Pack ${session.id}`, contactName: undefined, idempotencyKey: session.id })
        } else reportMoneyIssue('A pack was paid for but the credit could not be added', { userId, session: session.id, credit })
      }
    } else if (type === 'gift_card' && session.metadata.giftCardId) {
      // A gift card bought for someone: paid now, sent now or on the day chosen (the scheduled job sends those).
      // Only the first delivery finds it unpaid, so a retry sends nothing twice.
      const card = await markGiftPaid(supabase, session.metadata.giftCardId, session.payment_intent ?? null)
      if (card) {
        const venue = getVenue(card.venue_slug)
        const due = giftDue(card, Date.now())
        if (due) await sendGiftCard(supabase, card, appUrl)
        const amount = formatPrice(card.amount_cents / 100, paidCurrency)
        if (card.buyer_id) {
          try {
            await supabase.from('notifications').insert({
              user_id: card.buyer_id, type: 'gift_card',
              message: due
                ? `Your ${amount} gift card for ${card.to_name} at ${venue.name} is on its way to ${card.to_email}.`
                : `Your ${amount} gift card for ${card.to_name} at ${venue.name} will be emailed to ${card.to_email} on ${formatDate(card.send_on!)}.`,
            })
          } catch (err) { console.error('Failed to notify the buyer of a gift card:', err) }
        }
      }
    } else if (bookingId) {
      // Bookings are inserted already 'confirmed' at checkout time (before
      // payment), so status can't be used as the retry guard here the way it
      // is for split_payment — stripe_payment_id starting out null is what
      // marks this as the first successful payment for this booking. A
      // retried event finds it already set and skips re-sending the email.
      //
      // The status guard below is a different thing: the booking must still
      // be holding its slot for this payment to land. The release cron flips
      // an unpaid hold to 'cancelled' after 20 minutes, while a Stripe
      // Checkout Session stays payable for 24 hours — so a member can return
      // to an abandoned tab long after their court was released and pay for
      // it. Without the guard that silently resurrected the booking; and
      // where someone else had taken the slot meanwhile, no_double_booking
      // (migration 016) rejected the update, which went unnoticed because the
      // error was never read. Either way the member was charged.
      const { data: booking, error: bookingError } = await supabase.from('bookings').update({
        status: 'confirmed',
        payment_method: 'card',
        stripe_payment_id: session.payment_intent,
      }).eq('id', bookingId)
        .is('stripe_payment_id', null)
        .eq('payment_method', 'card') // not one that was paid from the Padel Wallet while this page was open
        .eq('status', 'confirmed')
        .select('date, start_time, end_time, duration_minutes, price_nzd, user_id, courts(name, type, venue_slug)')
        .maybeSingle()
      // Find me a game: the booker's share may be the last one in.
      if (booking) await settleGame(supabase, bookingId).catch(() => null)
      // Now the booker has paid, ask the friends on it to pay their share (never before: the booking might not happen).
      if (booking) await askFriendsToPay(supabase, bookingId).catch(e => console.error('Could not ask friends to pay', bookingId, e))

      if (!booking) {
        // Only one way to get here is fine: a retried delivery of the payment
        // the booking already carries (nothing to do). Otherwise the hold was
        // released before the payment landed, the slot was retaken so the
        // constraints rejected the update, or the booking was already paid
        // (a second payment page, or the Padel Wallet). In all of those the
        // member has paid for nothing, so give the money back rather than
        // leave them to discover it on their statement.
        const { data: current } = await supabase
          .from('bookings')
          .select('user_id, stripe_payment_id, payment_method, status')
          .eq('id', bookingId)
          .maybeSingle()

        if (session.payment_intent && current?.stripe_payment_id !== session.payment_intent) {
          const paidAlready = current?.status === 'confirmed' && (!!current.stripe_payment_id || current.payment_method !== 'card')
          const refunded = await refundIntent(session.payment_intent, bookingId)
          if (!paidAlready || !refunded) reportMoneyIssue(paidAlready ? 'A booking was paid twice and could not be refunded' : 'Payment landed for a booking that no longer holds its slot', {
            bookingId,
            paymentIntent: session.payment_intent,
            refunded,
            reason: bookingError?.message ?? 'hold already released',
          })
          if (current?.user_id) {
            await supabase.from('notifications').insert({
              user_id: current.user_id,
              type: paidAlready ? 'refund:/mybookings' : 'booking_released',
              message: paidAlready
                ? `That game was already paid for, so your second payment of ${formatPrice(amountPaid, paidCurrency)} ${refunded ? 'is being refunded to your card.' : 'needs to come back to you. We could not refund it automatically, so please get in touch and we will sort it out.'}`
                : refunded
                ? 'That court was released before your payment went through, so we have refunded you in full. Refunds take a few days to appear on your statement.'
                : 'That court was released before your payment went through, and we could not refund you automatically. Please get in touch and we will sort it out.',
            })
          }
        }
      } else if (booking.user_id) {
        // Gift credit held for the rest of this booking is now spent.
        const giftUsed = await settleGift(supabase, bookingId)
        // The card paid only the rest after gift credit. If that credit was given back in the meantime (an old
        // payment page paid after a second try without it), the club is short: someone needs to look.
        const giftPromised = Number(session.metadata.giftCents) || 0
        if (giftPromised > 0 && giftUsed < giftPromised) reportMoneyIssue('A booking was paid expecting gift credit that is no longer held', { bookingId, giftPromised, giftUsed })
        // The game moved to a cheaper time while the payment page was open: they paid the old price, so the difference goes back.
        const owedCents = bookerShareCents(Number(booking.price_nzd), Number(session.metadata.splitCount) || 1) - giftUsed
        const overCents = (Number(session.amount_total) || 0) - owedCents
        if (owedCents > 0 && overCents >= 50 && session.payment_intent && await refundPartial(session.payment_intent, overCents, `over-${session.id}`)) {
          await (supabase as any).from('bookings').update({ paid_cents: owedCents }).eq('id', bookingId)
          await supabase.from('notifications').insert({ user_id: booking.user_id, type: 'refund:/mybookings', message: `Your game got cheaper while you were paying, so ${formatPrice(overCents / 100, paidCurrency)} is going back to your card.` })
        }
        const { data: recipient } = await supabase
          .from('profiles')
          .select('email, full_name, nickname')
          .eq('id', booking.user_id)
          .single()

        if (recipient?.email) {
          try {
            const venueSlug = (booking.courts as any)?.venue_slug
            const venue = venueSlug ? getVenue(venueSlug) : null
            await sendBookingConfirmationEmail({
              to: recipient.email,
              name: recipient.nickname ?? recipient.full_name ?? 'there',
              court: `${(booking.courts as any)?.name ?? 'Court'} — ${(booking.courts as any)?.type ?? ''}`,
              date: formatDate(booking.date),
              time: fmtClockRange(booking.start_time, booking.end_time),
              duration: `${booking.duration_minutes} min`,
              // Their own share, card and wallet together, not the price of the whole court.
              ...paidWords(owedCents + giftUsed, Number(booking.price_nzd), currencyForRegion(venue?.region)),
              appUrl: getAppUrl(request), bookingId,
              specials: venueSlug ? getActiveSpecialsForVenueDate(venueSlug, booking.date) : [],
              venueLabel: venue ? `PadelTech · ${venue.name}, ${venue.region}` : 'PadelTech',
              venueName: venue?.name,
              // The rule it was booked under, the same words as the booking screen.
              cancelLine: await loadBookingRule(supabase, bookingId, venueSlug).then(r => `${freeUntilLine(r)}. ${afterText(r)}`).catch(() => undefined),
            })
          } catch (emailError) {
            // Booking is already confirmed — don't fail the webhook (and
            // trigger a Stripe retry) just because the email failed to send.
            console.error('Failed to send booking confirmation email:', emailError)
          }
        }

        await syncReceiveMoneyToXero(supabase, appUrl, {
          amount: amountPaid,
          currency: paidCurrency,
          description: `${(booking.courts as any)?.name ?? 'Court'} booking — ${formatDate(booking.date)}`,
          reference: `Booking ${session.id}`,
          contactName: recipient?.nickname ?? recipient?.full_name,
          idempotencyKey: session.id,
        })
      }
    }
  }
  return NextResponse.json({ received: true })
}
