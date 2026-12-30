import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { stripe } from '@/lib/stripe'
import { hoursUntilBooking } from '@/lib/timezone'
import { reportMoneyIssue } from '@/lib/report'
import { accountForIntent } from '@/lib/club-payments'
import { REFUND_APPLICATION_FEE } from '@/lib/connect-rules'
import { isFree } from '@/lib/cancellation-rules'
import { loadBookingRule } from '@/lib/cancellation-server'
import { returnGift } from '@/lib/gift-cards-server'
import { addCredit } from '@/lib/wallet-server'
import { cardMoney, refundMoney } from '@/lib/booker-money'
import { withLink } from '@/lib/notify-links'
import { refundHiresFor } from '@/lib/hire-server'
import { sendPushToUser } from '@/lib/push'
import { formatDate } from '@/lib/utils'
import { fmtClock } from '@/lib/clock'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'

export type CancellableBooking = {
  id: string
  user_id: string | null
  court_id: string
  date: string
  start_time: string
  price_nzd: number
  stripe_payment_id: string | null
  payment_method: string
}

export type CancellationResult = {
  isPaid: boolean
  hoursUntil: number
  creditAmount: number      // dollars added to their wallet (card, <24h notice)
  creditsRefunded: number   // session credits added to profiles.credits (credits payment, >=24h notice)
  refundFailed: boolean
  splitsRefunded: number    // co-players refunded to their card
  splitsWithdrawn: number   // unpaid split requests withdrawn
  giftBackCents: number     // gift credit put back on the player's gift card
  walletCents: number       // a full refund the player chose to keep as wallet credit
}

// Refunds one payment intent, tolerating the one failure that isn't a
// failure: a charge that's already fully refunded (a retried request racing
// a status guard upstream) errors exactly like a genuine problem would, but
// the money is already back where it belongs. Returns whether the payer has
// been made whole.
export async function refundIntent(paymentIntentId: string, bookingId: string): Promise<boolean> {
  try {
    const account = await accountForIntent(paymentIntentId)
    if (account) await stripe.refunds.create({ payment_intent: paymentIntentId, refund_application_fee: REFUND_APPLICATION_FEE }, { stripeAccount: account })
    else await stripe.refunds.create({ payment_intent: paymentIntentId })
    return true
  } catch (err: any) {
    if (err?.code === 'charge_already_refunded') return true
    // Someone is owed money and hasn't got it. This is the single most
    // expensive thing in the codebase to not notice.
    reportMoneyIssue('Stripe refund failed', {
      bookingId,
      paymentIntentId,
      stripeCode: err?.code,
      stripeMessage: err?.message,
    })
    return false
  }
}

// A refund of part of a payment (or all of it, with cents null), safe to retry:
// the idempotency key makes a repeated call a no-op rather than a second refund.
export async function refundPartial(paymentIntentId: string, cents: number | null, idempotencyKey: string): Promise<boolean> {
  try {
    const account = await accountForIntent(paymentIntentId)
    await stripe.refunds.create(
      { payment_intent: paymentIntentId, ...(cents ? { amount: Math.round(cents) } : {}), ...(account ? { refund_application_fee: REFUND_APPLICATION_FEE } : {}) },
      { idempotencyKey, ...(account ? { stripeAccount: account } : {}) },
    )
    return true
  } catch (err: any) {
    if (err?.code === 'charge_already_refunded') return true
    reportMoneyIssue('Stripe refund failed', { paymentIntentId, cents, stripeCode: err?.code, stripeMessage: err?.message })
    return false
  }
}

// What this person's card was actually charged, in cents. Asking Stripe
// beats recomputing price_nzd / shares: the booker is charged their share as
// the split stood at checkout, so a split added afterwards would make the
// recomputed figure smaller than the real charge and quietly under-credit
// them. Falls back to the recomputation only if Stripe can't be reached.
export async function amountPaidCents(
  paymentIntentId: string,
  fallbackDollars: number,
): Promise<number> {
  try {
    const account = await accountForIntent(paymentIntentId)
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, undefined, account ? { stripeAccount: account } : undefined)
    if (intent.amount_received > 0) return intent.amount_received
  } catch (err) {
    console.error('Could not read payment intent', paymentIntentId, err)
  }
  return Math.round(fallbackDollars * 100)
}

// Shared by both the member-facing cancel route and the Admin dashboard's
// staff cancel -- previously Admin's cancel bypassed all of this and just
// flipped the booking to 'cancelled' with no refund of any kind, silently
// leaving a paying customer's money uncollected.
//
// Cancellation policy (shown to the member before they confirm, see
// MyBookingsList):
//
//   * The person cancelling: the club's free window (24hrs unless the club changed it, see
//     lib/cancellation-rules.ts) before the booking's start time
//     = a full refund (the card charge refunded via Stripe, or a full
//     session credit back for a booking paid with session credits); under
//     24hrs = 50% of what they paid back as account credit for a card
//     booking, or nothing back for a credits booking -- a punch-card session
//     is all-or-nothing, there's no partial session to return.
//
//   * Everyone else on a split booking: always refunded in full, whatever
//     the notice. They didn't make the decision to cancel, so the late
//     penalty shouldn't land on them.
//
//   * A staff cancellation (byStaff): nobody is penalised, including the
//     booker. The club cancels for the club's own reasons -- a flooded
//     court, maintenance, a double-booking -- and charging a member half
//     their money for that isn't defensible.
//
// Unpaid split requests are withdrawn rather than left sitting in the
// invitee's My bookings, where paying one would buy a share of a court
// nobody is playing on.
export async function applyCancellationRefund(
  admin: SupabaseClient<Database>,
  booking: CancellableBooking,
  // rain: an outdoor game cancelled because rain is likely, at a club that refunds those in full (lib/rain-server.ts).
  // unpaid: the release job letting go of a court the booker never paid for (the wording says so).
  // toWallet: the player chose credit over a card refund (only their own money, and only when it all comes back).
  options: { byStaff?: boolean; rain?: boolean; unpaid?: boolean; toWallet?: boolean } = {},
): Promise<CancellationResult> {
  // It is cancelled by now, so no payment can land on it any more. Read how it was paid again: one that landed between
  // the caller looking and the booking being cancelled has to be given back too.
  const { data: latest } = await admin.from('bookings').select('stripe_payment_id, payment_method, price_nzd').eq('id', booking.id).maybeSingle()
  if (latest) booking = { ...booking, stripe_payment_id: latest.stripe_payment_id, payment_method: latest.payment_method ?? booking.payment_method, price_nzd: Number(latest.price_nzd) }
  const isPaid = !!booking.stripe_payment_id || booking.payment_method === 'credits' || booking.payment_method === 'gift'
  // Measured against the court's own clock. Reading the booking's wall time
  // as the server's (UTC on Vercel) put this twelve hours out for NZ, so
  // anyone cancelling between 12 and 24 hours before play cleared the 24-hour
  // bar and was refunded in full -- while the browser, which does know the
  // member's timezone, had just told them they'd get 50%.
  const { data: court } = await admin
    .from('courts')
    .select('venue_slug')
    .eq('id', booking.court_id)
    .single()
  const hoursUntil = hoursUntilBooking(booking.date, booking.start_time, court?.venue_slug)
  // The rule it was booked under: how long before play is free, and what comes back after that (half as credit by default).
  const rule = await loadBookingRule(admin, booking.id, court?.venue_slug)
  const fullRefund = options.byStaff === true || options.rain === true || isFree(hoursUntil, rule)
  const lateCredit = rule.after === 'half'

  let creditAmount = 0
  let creditsRefunded = 0
  let refundFailed = false
  let splitsRefunded = 0
  let splitsWithdrawn = 0
  // Everyone with a share, to be told the game is off (and whether money is coming back).
  const told: { id: string; refunded: number }[] = []
  // What the booker got back, kept on the booking so My bookings can say "Refunded $X" afterwards.
  let refund: { cents: number; kind: 'card' | 'credit' | 'session' | 'gift' } | null = null

  // Everyone who paid a share, refunded in full. Done before the booker's
  // own branch so a failure here still surfaces through refundFailed even
  // when the booker's side succeeds.
  const { data: paidSplits } = await (admin as any)
    .from('booking_splits')
    .select('id, user_id, stripe_payment_id, amount_nzd, covered_by')
    .eq('booking_id', booking.id)
    .eq('status', 'paid')

  for (const split of paidSplits ?? []) {
    if (!split.stripe_payment_id) continue
    if (await refundIntent(split.stripe_payment_id, booking.id)) {
      // .eq('status','paid') keeps a retry from counting the same seat
      // twice; the refund itself is already idempotent via refundIntent.
      const { data: marked } = await admin
        .from('booking_splits')
        .update({ status: 'refunded' })
        .eq('id', split.id)
        .eq('status', 'paid')
        .select('id')
        .maybeSingle()
      if (marked) { splitsRefunded++; if (split.user_id) told.push({ id: split.user_id, refunded: split.covered_by ? 0 : Number(split.amount_nzd) || 0 }) } // covered: the money goes back to the booker
    } else {
      refundFailed = true
    }
  }

  // Requests nobody has paid yet: withdraw them so they can't be paid
  // against a cancelled court. pay-split already refuses anything that
  // isn't 'pending', so this closes that door on its own.
  const { data: withdrawn } = await admin
    .from('booking_splits')
    .update({ status: 'cancelled' })
    .eq('booking_id', booking.id)
    .eq('status', 'pending')
    .select('id, user_id')
  splitsWithdrawn = withdrawn?.length ?? 0
  for (const w of (withdrawn ?? []) as any[]) if (w.user_id) told.push({ id: w.user_id, refunded: 0 })
  // Free seats (given away on a court the booker paid for) go with the booking. They carried no money, so they never
  // count towards anyone's share below.
  await (admin as any).from('booking_splits').update({ status: 'cancelled' }).eq('booking_id', booking.id).eq('status', 'paid').eq('amount_nzd', 0).is('stripe_payment_id', null)
  const paidShares = ((paidSplits ?? []) as any[]).filter(sp => Number(sp.amount_nzd) > 0).length

  // The booker's own card money: what the booking was paid with (or its own slice, for a week paid as part of several),
  // less anything given back since, plus anything paid to move it (lib/booker-money.ts).
  let walletCents = 0
  if (booking.stripe_payment_id || booking.payment_method === 'gift') {
    const shareCount = paidShares + splitsWithdrawn + 1
    const money = await cardMoney(admin, booking, booking.price_nzd / shareCount)
    const total = money.reduce((t, m) => t + m.cents, 0)
    if (fullRefund) {
      if (options.toWallet && booking.user_id && court?.venue_slug && total > 0
        && await addCredit(admin, { userId: booking.user_id, venueSlug: court.venue_slug, cents: total, source: 'cancel', bookingId: booking.id })) {
        walletCents = total
        refund = { cents: total, kind: 'credit' }
      } else {
        let back = 0
        for (const m of money) if (await refundMoney(m, m.cents, `cancel-${booking.id}`)) back += m.cents; else refundFailed = true
        if (back > 0) refund = { cents: back, kind: 'card' }
      }
    } else if (booking.user_id && lateCredit) {
      // Half of what this person actually paid -- not half the court fee. On a $120 court split four ways the booker is
      // charged $30, and crediting half the fee handed them $60 for a $30 booking.
      const half = Math.round(total / 2)
      if (half > 0 && court?.venue_slug && await addCredit(admin, { userId: booking.user_id, venueSlug: court.venue_slug, cents: half, source: 'cancel', bookingId: booking.id })) {
        creditAmount = half / 100
        refund = { cents: half, kind: 'credit' }
      } else if (half > 0) {
        // A database without the wallet (change 083): whole dollars on the profile, as before.
        creditAmount = Math.round(half / 100)
        await admin.rpc('increment_credits', { p_user_id: booking.user_id, p_amount: creditAmount })
        if (creditAmount > 0) refund = { cents: creditAmount * 100, kind: 'credit' }
      }
    }
  } else if (booking.payment_method === 'credits' && booking.user_id && fullRefund) {
    creditsRefunded = 1
    refund = { cents: 1, kind: 'session' }
    await admin.rpc('increment_credits', { p_user_id: booking.user_id, p_amount: 1 })
    await admin.from('credit_transactions').insert({
      user_id: booking.user_id,
      amount: 1,
      type: 'refund',
      booking_id: booking.id,
      description: options.byStaff
        ? 'Session credit refunded — booking cancelled by the club'
        : 'Session credit refunded — booking cancelled with 24+ hours notice',
    })
  }

  // Gift credit: anything only held goes straight back; what was spent comes back by the same rule as a card
  // payment (all of it with enough notice or when the club cancels, half after that if the club gives half back).
  const giftBackCents = await returnGift(admin, booking.id, fullRefund ? 'full' : lateCredit ? 'half' : 'none')
  if (!refund && giftBackCents > 0) refund = { cents: giftBackCents, kind: 'gift' }

  // Best effort: the columns only exist once the refund-record database change has been run, and a failure here
  // must never undo or hide a refund that has already gone out.
  if (refund) {
    try { await (admin as any).from('bookings').update({ refund_cents: refund.cents, refund_kind: refund.kind }).eq('id', booking.id) } catch {}
  }

  // Off the Play page, and anyone who joined it there hears about it too.
  const { data: listed } = await (admin as any).from('open_matches').update({ status: 'cancelled' }).eq('booking_id', booking.id).in('status', ['open', 'full']).select('id')
  if (listed?.length) {
    const { data: joined } = await (admin as any).from('open_match_players').select('player_id').in('match_id', listed.map((m: any) => m.id)).eq('status', 'accepted')
    for (const j of (joined ?? []) as any[]) if (j.player_id && !told.some(t => t.id === j.player_id)) told.push({ id: j.player_id, refunded: 0 })
  }
  await tellSharePlayers(admin, booking, told, options).catch(() => {})
  // Gear hired for the game comes back in full: it was never used.
  await refundHiresFor(admin, booking.id).catch(err => reportMoneyIssue('Could not refund gear hire for a cancelled game', { bookingId: booking.id, error: String(err) }))
  return { isPaid, hoursUntil, creditAmount, creditsRefunded, refundFailed, splitsRefunded, splitsWithdrawn, giftBackCents, walletCents }
}

// The other players on a cancelled game hear about it (bell + phone alert), not just the game's chat: who cancelled,
// and either "nothing to pay" or "your share is being refunded". Best effort; it never stops a cancellation.
async function tellSharePlayers(admin: SupabaseClient<Database>, booking: CancellableBooking, told: { id: string; refunded: number }[], options: { byStaff?: boolean; rain?: boolean; unpaid?: boolean }) {
  const people = told.filter(t => t.id && t.id !== booking.user_id)
  if (!people.length) return
  const db = admin as any
  const [{ data: court }, { data: booker }] = await Promise.all([
    db.from('courts').select('name, venue_slug').eq('id', booking.court_id).maybeSingle(),
    booking.user_id ? db.from('profiles').select('nickname, full_name').eq('id', booking.user_id).maybeSingle() : Promise.resolve({ data: null }),
  ])
  const who = ((booker?.nickname ?? booker?.full_name ?? '') as string).trim().split(' ')[0]
  const when = `${formatDate(booking.date)} at ${fmtClock(booking.start_time)}`
  const what = `the game on ${when}${court?.name ? ` (${court.name})` : ''}`
  const how = options.unpaid ? `${who || 'The booker'} didn\u2019t finish paying for ${what}, so the court was released.`
    : options.rain ? `Rain was likely, so ${what} was cancelled.`
    : options.byStaff ? `${what.charAt(0).toUpperCase() + what.slice(1)} was cancelled.`
    : `${who || 'The booker'} cancelled ${what}.`
  const currency = currencyForVenueSlug(court?.venue_slug ?? null)
  for (const p of people) {
    const tail = p.refunded > 0 ? ` Your ${formatPrice(p.refunded, currency)} share is being refunded to your card.` : ' There\u2019s nothing to pay.'
    const message = how + tail
    try { await db.from('notifications').insert({ user_id: p.id, type: withLink('booking_cancelled', '/mybookings'), message: message.slice(0, 500) }) } catch { /* best effort */ }
    try { await sendPushToUser(db, p.id, { title: options.unpaid ? 'Court released' : 'Game cancelled', body: message.slice(0, 140), url: '/mybookings' }) } catch { /* best effort */ }
  }
}
