// Server-only: first come, first serve. An open spot (a booking_splits row with an invite link and nobody on it) is
// taken by paying. Starting to pay holds the spot for 10 minutes; Stripe confirming the payment puts the player on it.
// If the game filled up (or was cancelled) while they paid, the money goes straight back. Rules: lib/first-come.ts.
import { createCheckout, paymentTarget } from '@/lib/club-payments'
import { refundIntent } from '@/lib/cancellation'
import { claimInvite, inviteShare, inviteState, isInviteToken, loadInvite } from '@/lib/invites'
import { currencyForVenueSlug, formatPrice, type CurrencyCode } from '@/lib/currency'
import { getVenue } from '@/lib/venues'
import { formatDate } from '@/lib/utils'
import { fmtClock } from '@/lib/clock'
import { withLink } from '@/lib/notify-links'
import { sendPushToUser } from '@/lib/push'
import { postUpdate } from '@/lib/chat-server'
import { HOLD_MINUTES, holdUntil, seatFreeFor, spotSummary, type SeatRow } from '@/lib/first-come'

// Whether database change 079 (the hold) has been run. Without it, open spots work the old way (join, then pay).
export async function firstComeReady(admin: any): Promise<boolean> {
  const { error } = await admin.from('booking_splits').select('held_by').limit(1)
  return !error
}

type Row = SeatRow & { created_at?: string; name?: string | null }

// Every spot on a game with the player's first name, in the order they were made.
export async function loadSeats(admin: any, bookingId: string): Promise<Row[]> {
  const { data } = await admin.from('booking_splits').select('id, user_id, status, invite_token, held_by, held_until, amount_nzd, created_at').eq('booking_id', bookingId).order('created_at')
  const rows = (data ?? []) as Row[]
  const ids = Array.from(new Set(rows.map(r => r.user_id).filter(Boolean))) as string[]
  const { data: ps } = ids.length ? await admin.from('profiles').select('id, nickname, full_name').in('id', ids) : { data: [] }
  const name = new Map(((ps ?? []) as any[]).map(p => [p.id, String(p.nickname ?? p.full_name ?? 'Player').trim().split(' ')[0]]))
  return rows.map(r => ({ ...r, name: r.user_id ? name.get(r.user_id) ?? 'Player' : null }))
}

// What the join page shows: who's in (booker first) and how many spots are left for this person.
export type SpotView = { names: string[]; open: number; held: number; total: number; filled: number }
export async function spotView(admin: any, bookingId: string, bookerName: string, viewerId: string | null, nowMs: number): Promise<SpotView> {
  const rows = await loadSeats(admin, bookingId)
  const s = spotSummary(rows, viewerId, nowMs)
  return { names: [bookerName, ...rows.filter(r => r.user_id && r.status !== 'cancelled').map(r => r.name ?? 'Player')], open: s.open, held: s.held, total: s.total, filled: s.filled }
}

// One conditional update, tried under each of the ways a spot can be free for this person (nobody's hold, a hold that
// has run out, their own hold). Each try is atomic on its own, so two people can't both win the same spot. (Separate
// tries because PostgREST refuses an or= filter on these columns in an update.)
async function updateIfFree(admin: any, id: string, userId: string, nowIso: string, patch: Record<string, unknown>, select: string): Promise<any | null> {
  const ways = [(q: any) => q.is('held_until', null), (q: any) => q.lt('held_until', nowIso), (q: any) => q.eq('held_by', userId)]
  for (const way of ways) {
    const { data } = await way(admin.from('booking_splits').update(patch).eq('id', id).is('user_id', null).eq('status', 'pending')).select(select).maybeSingle()
    if (data) return data
  }
  return null
}

// Hold one spot for this person: the given one if it's free, otherwise any other free spot on the game. Atomic per
// row (only matches while nobody is on it and nobody else's hold is running), so two people can't hold the same spot.
async function holdASeat(admin: any, bookingId: string, preferId: string, userId: string, nowMs: number): Promise<Row | null> {
  const rows = await loadSeats(admin, bookingId)
  const mine = rows.find(r => r.held_by === userId && !r.user_id && r.status === 'pending')
  const order = [mine, rows.find(r => r.id === preferId), ...rows].filter(Boolean) as Row[]
  const nowIso = new Date(nowMs).toISOString()
  for (const r of order) {
    if (!seatFreeFor(r, userId, nowMs)) continue
    const data = await updateIfFree(admin, r.id, userId, nowIso, { held_by: userId, held_until: holdUntil(nowMs) }, 'id, invite_token')
    if (data) return { ...r, ...data }
  }
  return null
}

export type StartResult =
  | { url: string }
  | { joined: true }
  | { full: true }
  | { busy: true; minutes: number }
  | { error: string; status: number }

// "Pay & join": hold a spot and open Stripe's page for it.
export async function startFirstCome(admin: any, input: { userId: string; token: unknown; origin: string; nowMs: number }): Promise<StartResult> {
  if (!isInviteToken(input.token)) return { error: "This link isn't valid.", status: 404 }
  const { record, featureMissing } = await loadInvite(admin, input.token)
  if (featureMissing || !record) return { error: "This link isn't valid.", status: 404 }
  const state = inviteState(record)
  if (state === 'cancelled') return { error: 'This game was cancelled.', status: 410 }
  if (state === 'expired') return { error: 'This game has already started.', status: 410 }
  if (record.booking.user_id === input.userId) return { error: 'This is your own game. Send the link to your group.', status: 400 }
  const { data: already } = await admin.from('booking_splits').select('id').eq('booking_id', record.bookingId).eq('user_id', input.userId).neq('status', 'cancelled').limit(1)
  if (already?.length) return { error: "You're already in this game.", status: 400 }
  // A free seat (the booker paid for the whole court): nothing to pay, so it's simply taken.
  if (record.free) {
    const r = await claimInvite(admin, input.userId, input.token)
    return 'error' in r ? { error: r.error, status: r.status } : { joined: true }
  }
  if (!(await firstComeReady(admin))) return { error: 'This is not switched on yet.', status: 503 }

  const seat = await holdASeat(admin, record.bookingId, record.splitId, input.userId, input.nowMs)
  if (!seat) {
    const s = spotSummary(await loadSeats(admin, record.bookingId), input.userId, input.nowMs)
    return s.held > 0 ? { busy: true, minutes: HOLD_MINUTES } : { full: true }
  }

  const slug = record.booking.venueSlug ?? ''
  const currency = currencyForVenueSlug(slug)
  const share = inviteShare(record)
  const cents = Math.round(share * 100)
  try {
    const target = await paymentTarget(admin, slug, cents)
    const session = await createCheckout({
      payment_method_types: ['card'],
      mode: 'payment',
      line_items: [{ price_data: { currency, product_data: {
        name: `${record.organiserName ?? 'A friend'}'s game · your spot`,
        description: `${record.booking.courtName ?? 'Court'} · ${getVenue(slug).name} · ${formatDate(record.booking.date)} at ${fmtClock(record.booking.start_time)}`,
      }, unit_amount: cents }, quantity: 1 }],
      success_url: `${input.origin}/mybookings?open=${record.bookingId}&joined=1`,
      cancel_url: `${input.origin}/join/${seat.invite_token}`,
      metadata: { type: 'first_come', splitId: seat.id, bookingId: record.bookingId, userId: input.userId },
    }, target)
    return { url: session.url! }
  } catch (err) {
    // Let the spot go again straight away rather than leave it held for nobody.
    await admin.from('booking_splits').update({ held_by: null, held_until: null }).eq('id', seat.id).eq('held_by', input.userId)
    console.error('Could not open first-come checkout', err)
    return { error: 'Could not open the payment page. Please try again.', status: 500 }
  }
}

// Stripe says a spot was paid for. Put the player on it (or on another free spot); if the game filled up or was
// cancelled meanwhile, refund. First delivery only.
export async function claimPaidSeat(admin: any, input: { splitId: string; bookingId: string; userId: string; paymentIntent: string | null; amount: number; currency: CurrencyCode }):
  Promise<{ joined: boolean; payerName: string }> {
  const nowMs = Date.now(), nowIso = new Date(nowMs).toISOString()
  const { data: payer } = await admin.from('profiles').select('nickname, full_name').eq('id', input.userId).maybeSingle()
  const payerName = String(payer?.nickname ?? payer?.full_name ?? 'Someone').trim().split(' ')[0]
  // A retried delivery: this payment is already on a spot.
  if (input.paymentIntent) {
    const { data: done } = await admin.from('booking_splits').select('id').eq('booking_id', input.bookingId).eq('stripe_payment_id', input.paymentIntent).limit(1)
    if (done?.length) return { joined: false, payerName }
  }
  const { data: booking } = await admin.from('bookings').select('status, user_id, date, start_time, courts(name)').eq('id', input.bookingId).maybeSingle()
  const { data: already } = await admin.from('booking_splits').select('id').eq('booking_id', input.bookingId).eq('user_id', input.userId).neq('status', 'cancelled').limit(1)
  const take = (id: string) => updateIfFree(admin, id, input.userId, nowIso, {
    user_id: input.userId, status: 'paid', stripe_payment_id: input.paymentIntent, amount_nzd: input.amount, held_by: null, held_until: null,
  }, 'id')
  let seatId: string | null = null
  if (booking && booking.status === 'confirmed' && !already?.length) {
    seatId = (await take(input.splitId))?.id ?? null
    if (!seatId) {
      for (const r of await loadSeats(admin, input.bookingId)) {
        if (r.id === input.splitId || !seatFreeFor(r, input.userId, nowMs)) continue
        seatId = (await take(r.id))?.id ?? null
        if (seatId) break
      }
    }
  }
  const money = formatPrice(input.amount, input.currency)
  if (!seatId) {
    // Full, cancelled, or they were already in: their money goes back.
    const back = input.paymentIntent ? await refundIntent(input.paymentIntent, input.bookingId) : false
    const why = booking?.status !== 'confirmed' ? 'That game was cancelled before your payment went through'
      : already?.length ? 'You were already in that game' : 'The game filled up while you were paying'
    const message = back ? `${why}, so your ${money} is being refunded to your card.` : `${why}. We're refunding your ${money} and will be in touch.`
    await admin.from('notifications').insert({ user_id: input.userId, type: withLink('first_come_refund', '/find-a-game'), message })
    await sendPushToUser(admin, input.userId, { title: back ? 'Refunded' : 'About your payment', body: message, url: '/find-a-game' }).catch(() => {})
    return { joined: false, payerName }
  }
  // Tell the booker, and the game's chat.
  const s = spotSummary(await loadSeats(admin, input.bookingId), null, nowMs)
  const full = s.open + s.held === 0
  if (booking?.user_id) {
    const message = full ? `${payerName} paid and is in. Your game is full!` : `${payerName} paid and is in · ${s.filled} of ${s.total} spots filled.`
    await admin.from('notifications').insert({ user_id: booking.user_id, type: withLink('first_come_joined', `/mybookings?open=${input.bookingId}`), message })
    await sendPushToUser(admin, booking.user_id, { title: full ? 'Game full' : 'Spot taken', body: message, url: `/mybookings?open=${input.bookingId}` }).catch(() => {})
  }
  await postUpdate(admin, input.bookingId, `${payerName} paid and joined ✓`).catch(() => {})
  return { joined: true, payerName }
}
