// A player changes their own booking: what every other time would cost them, and the move itself with the money that goes
// with it. Dearer: the booker pays the difference first (wallet, then card). Cheaper: the difference comes back, to the
// Padel Wallet or the card, whichever they choose. Friends never pay for a move they didn't make (lib/wallet.ts shareMove).
import { loadPricer } from '@/lib/booking-price'
import { cardMoney, refundMoney, takeMoney } from '@/lib/booker-money'
import { refundPartial } from '@/lib/cancellation'
import { freeSpots } from '@/lib/free-spots'
import { returnGiftPart } from '@/lib/gift-cards-server'
import { addCredit, walletReady } from '@/lib/wallet-server'
import { shareMove, type OtherShare } from '@/lib/wallet'
import { bookerShareCents } from '@/lib/share-rules'
import { afterMove } from '@/lib/move-booking'
import { afterAnswer } from '@/lib/after-answer'
import { notifyWaitlistForSlot } from '@/lib/waitlist'
import { reportMoneyIssue } from '@/lib/report'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { dayHours, fromMinutes, toMinutes } from '@/lib/venue-hours'
import { loadCoach } from '@/lib/lessons-server'
import { venueClock } from '@/lib/today'
import { withLink } from '@/lib/notify-links'
import { racketsForMove } from '@/lib/hire-server'
import { sendPushToUser } from '@/lib/push'
import type { Spot } from '@/lib/spot'

const cents = (dollars: number) => Math.round(Number(dollars) * 100)

// paid: money moves with the price. owed: not paid for yet, so only the price changes. fixed: a membership, the desk or
// session credits paid for it, so there is no price to change.
export type ChangeInfo = {
  id: string; slug: string; kind: 'paid' | 'owed' | 'fixed'; openPayment: boolean; userId: string
  now: Spot; minutes: number; priceCents: number; others: OtherShare[]; courts: { id: string; name: string; type: string | null; price_per_hour: number; price_per_hour_peak: number | null }[]
  booking: any; coachId: string | null
  priceAt: (courtId: string, date: string, start: string) => { priceCents: number; offerKept: boolean }
  centsFor: (courtId: string, date: string, start: string) => number
}

export async function loadChange(admin: any, bookingId: string): Promise<ChangeInfo | null> {
  // The club's courts need the booking's club first; everything else is read at the same time.
  const loadBooking = async () => {
    const { data: b } = await admin.from('bookings').select('*, courts(name, type, venue_slug, is_indoor)').eq('id', bookingId).maybeSingle()
    const { data: courts } = b ? await admin.from('courts').select('id, name, type, price_per_hour, price_per_hour_peak').eq('venue_slug', b.courts?.venue_slug).eq('is_active', true).order('name') : { data: null }
    return { b, courts }
  }
  const [{ b, courts }, pricer, ready, { data: splits }] = await Promise.all([
    loadBooking(), loadPricer(admin, bookingId), walletReady(admin),
    admin.from('booking_splits').select('id, amount_nzd, status').eq('booking_id', bookingId).in('status', ['pending', 'paid']),
  ])
  if (!b || !pricer) return null
  const slug = b.courts?.venue_slug as string
  const priceCents = cents(b.price_nzd)
  // Free seats carry no share.
  const others: OtherShare[] = ((splits ?? []) as any[]).filter(s => !(s.status === 'paid' && Number(s.amount_nzd) === 0)).map(s => ({ id: s.id, cents: cents(s.amount_nzd), paid: s.status === 'paid' }))
  // Before database change 083 a move is free, as it always was.
  const kind = !ready ? 'fixed' : b.stripe_payment_id || b.payment_method === 'gift' ? 'paid' : b.payment_method === 'card' ? 'owed' : 'fixed'
  const list = (courts ?? []) as ChangeInfo['courts'], byId = new Map(list.map(c => [c.id, c]))
  const now: Spot = { date: b.date, start: String(b.start_time).slice(0, 5), courtId: b.court_id }
  const priceAt = (courtId: string, date: string, start: string) => {
    if (kind === 'fixed' || !byId.has(courtId) || (courtId === now.courtId && date === now.date && start === now.start)) return { priceCents, offerKept: true }
    const p = pricer.priceAt(byId.get(courtId), date, start)
    return { priceCents: cents(p.price), offerKept: p.offerKept }
  }
  return {
    id: b.id, slug, kind, openPayment: kind === 'owed' && !b.pay_by, userId: b.user_id, now, minutes: b.duration_minutes, priceCents, others, courts: list, booking: b, coachId: b.coach_id ?? null, priceAt,
    centsFor: (courtId, date, start) => kind === 'paid' ? shareMove(priceCents, priceAt(courtId, date, start).priceCents, others).bookerCents : 0,
  }
}

// Whether a lesson's coach works then, for the whole lesson. Always yes for a game without a coach.
export async function coachWorks(admin: any, c: ChangeInfo, date: string): Promise<(startMin: number) => boolean> {
  if (!c.coachId) return () => true
  const coach = await loadCoach(admin, c.coachId), day = coach?.hours ? dayHours(coach.hours, date) : null
  return start => !!day && start >= toMinutes(day.open) && start + c.minutes <= (toMinutes(day.close) || 1440)
}

export type ChangeRow = { start: string; courts: { id: string; cents: number }[] }
// Whether the club has the booking's hired rackets free then. Always yes with no rackets, or at the time it is already on.
export async function gearFree(admin: any, c: ChangeInfo, date: string, nowMs: number): Promise<(startMin: number) => boolean> {
  const g = await racketsForMove(admin, c.id, c.slug, date, nowMs)
  return start => !g || (date === c.now.date && start === toMinutes(c.now.start)) || g.fits(start, c.minutes)
}

// Every start time on a day with the courts that are free, and what each means for the booker's money. `short`: some times
// were left out because their hired rackets are taken then.
export async function changeRows(admin: any, c: ChangeInfo, date: string, nowMs: number): Promise<{ rows: ChangeRow[]; short: boolean }> {
  const clock = venueClock(c.slug, nowMs)
  const [{ data: rows }, settings, { data: lessons }, coachIn, gear] = await Promise.all([
    admin.from('bookings').select('id, court_id, date, start_time, end_time, status').in('court_id', c.courts.map(x => x.id)).eq('date', date).in('status', ['pending', 'confirmed', 'blocked']),
    loadVenueSettings(admin),
    c.coachId ? admin.from('bookings').select('id, start_time, end_time').eq('coach_id', c.coachId).eq('date', date).in('status', ['pending', 'confirmed']).neq('id', c.id) : Promise.resolve({ data: [] }),
    coachWorks(admin, c, date), gearFree(admin, c, date, nowMs),
  ])
  const coachBusy = ((lessons ?? []) as any[]).map(l => [toMinutes(l.start_time), toMinutes(l.end_time) || 1440])
  const free = freeSpots({ courtIds: c.courts.map(x => x.id), bookings: (rows ?? []) as any[], week: weekFor(settings, c.slug), date, minutes: c.minutes, moving: { ...c.booking }, today: clock.date, nowMin: clock.minutes + 1 })
    .filter(r => coachIn(r.start) && !coachBusy.some(([from, to]) => from < r.start + c.minutes && to > r.start))
  const ok = free.filter(r => gear(r.start))
  return { rows: ok.map(r => ({ start: fromMinutes(r.start), courts: r.free.map(id => ({ id, cents: c.centsFor(id, date, fromMinutes(r.start)) })) })), short: ok.length < free.length }
}

export type MoveResult = { ok: true; backCents: number; backTo: 'wallet' | 'card' | 'both' | null; refundFailed: boolean } | { ok: false; taken: boolean; error: string }

// Makes the move, then settles the money. Only ever from where the booking was when it was priced, so the same change can't
// happen (or pay back) twice.
export async function applyChange(admin: any, c: ChangeInfo, to: Spot, o: { changeId: string; moveTo: 'wallet' | 'card'; free?: boolean; quietInChat?: boolean }): Promise<MoveResult> {
  const end = toMinutes(to.start) + c.minutes, target = o.free ? { priceCents: c.priceCents, offerKept: true } : c.priceAt(to.courtId, to.date, to.start)
  const share = shareMove(c.priceCents, target.priceCents, c.others)
  // The card money as it stands before anything changes (the price is what a missing Stripe answer falls back on).
  const own = bookerShareCents(c.priceCents / 100, c.others.length + 1) - (Number(c.booking.gift_cents) || 0)
  const money = c.kind === 'paid' && share.bookerCents < 0 ? await cardMoney(admin, c.booking, Math.max(0, own) / 100) : []
  const { data: moved, error } = await admin.from('bookings')
    .update({ date: to.date, start_time: `${to.start}:00`, end_time: `${fromMinutes(end)}:00`, court_id: to.courtId, ...(target.priceCents !== c.priceCents ? { price_nzd: target.priceCents / 100 } : {}), ...(c.booking.offer_id && !target.offerKept ? { offer_id: null } : {}) })
    .eq('id', c.id).eq('status', 'confirmed').eq('court_id', c.now.courtId).eq('date', c.now.date).eq('start_time', c.booking.start_time)
    .select('id').maybeSingle()
  if (error) return error.code === '23P01' || error.code === '23505' ? { ok: false, taken: true, error: 'That time has just been taken. Pick another one.' } : { ok: false, taken: false, error: 'Could not change the booking. Please try again.' }
  if (!moved) return { ok: false, taken: false, error: 'This booking has already changed. Refresh to see where it is now.' }

  let backCents = 0, toCard = 0, toWallet = 0, refundFailed = false
  if (share.bookerCents < 0) {
    // Card money first, so choosing the card gives as much of it as there is; the rest was wallet credit and goes back there.
    const due = -share.bookerCents, taken = await takeMoney(admin, c.id, money, due), card = taken.reduce((t, x) => t + x.cents, 0)
    if (card > 0) {
      if (o.moveTo === 'wallet' && await addCredit(admin, { userId: c.userId, venueSlug: c.slug, cents: card, source: 'change', bookingId: c.id })) toWallet += card
      else for (const x of taken) { if (await refundMoney({ ...x.from, whole: false }, x.cents, `change-${o.changeId}`)) toCard += x.cents; else refundFailed = true }
    }
    if (due > card) toWallet += await returnGiftPart(admin, c.id, due - card)
    backCents = toCard + toWallet
    if (backCents < due && !refundFailed) reportMoneyIssue('A cheaper move gave back less than it should have', { bookingId: c.id, due, given: backCents })
  }
  await moveShares(admin, c, share.others, o.changeId)
  // The time it left is free again; the Play page follows, and everyone else in the game is told. The player doesn't wait
  // for any of that: their game has moved.
  await afterAnswer('telling people about a moved game', async () => {
    await Promise.all([
      notifyWaitlistForSlot(admin, { courtId: c.now.courtId, date: c.now.date, startTime: c.booking.start_time, durationMinutes: c.minutes }),
      afterMove(admin, c.id, { ...c.now, start: c.booking.start_time }, c.userId, false, o.quietInChat === true),
    ])
  })
  return { ok: true, backCents, backTo: toCard && toWallet ? 'both' : toCard ? 'card' : toWallet ? 'wallet' : null, refundFailed }
}

// Friends still to pay owe their share of the new price; friends who have paid get their part of a saving back on their card.
async function moveShares(admin: any, c: ChangeInfo, next: { id: string; cents: number; backCents: number }[], changeId: string) {
  await Promise.all(next.map(async s => {
    const was = c.others.find(o => o.id === s.id)!
    if (was.cents === s.cents) return
    const { data: row } = await admin.from('booking_splits').update({ amount_nzd: s.cents / 100 }).eq('id', s.id).eq('status', was.paid ? 'paid' : 'pending').select('user_id, stripe_payment_id, covered_by').maybeSingle()
    if (!row || s.backCents <= 0 || !row.stripe_payment_id) return
    if (!await refundPartial(row.stripe_payment_id, s.backCents, `change-${changeId}-${s.id}`)) return // reported by refundPartial
    const who = row.covered_by ?? row.user_id
    if (!who) return
    const url = `/mybookings?open=${c.id}`, message = `Your game moved to a cheaper time, so ${formatPrice(s.backCents / 100, currencyForVenueSlug(c.slug))} is going back to your card.`
    try { await admin.from('notifications').insert({ user_id: who, type: withLink('refund', url), message }) } catch { /* best effort */ }
    await sendPushToUser(admin, who, { title: 'Money back', body: message, url }).catch(() => {})
  }))
}

// The card payment for a dearer time has landed: make the move. If the time went while they paid, all of it goes back.
export async function finishPaidChange(admin: any, changeId: string, paymentIntent: string | null): Promise<{ done: boolean; courtName: string } | null> {
  const { data: row } = await admin.from('booking_changes').select('*').eq('id', changeId).maybeSingle()
  // Claimed by this delivery only; a repeat finds it settled. A page left open past its time ('dropped') can still be paid.
  if (!row || row.stripe_payment_id || !['waiting', 'dropped'].includes(row.status)) return null
  const { data: mine } = await admin.from('booking_changes').update({ stripe_payment_id: paymentIntent }).eq('id', changeId).is('stripe_payment_id', null).select('id').maybeSingle()
  if (!mine) return null
  try { return await settlePaidChange(admin, row, paymentIntent) } catch (err) {
    // It has been paid and won't be tried again, so someone has to look.
    reportMoneyIssue('A paid change to a booking stopped halfway', { bookingId: row.booking_id, changeId, paymentIntent, error: err instanceof Error ? err.message : String(err) })
    return null
  }
}

async function settlePaidChange(admin: any, row: any, paymentIntent: string | null): Promise<{ done: boolean; courtName: string } | null> {
  const changeId = row.id as string
  const { refundIntent } = await import('@/lib/cancellation')
  const { releaseGiftHolds, settleGift } = await import('@/lib/gift-cards-server')
  const c = await loadChange(admin, row.booking_id), to: Spot = { date: row.to_date, start: String(row.to_start).slice(0, 5), courtId: row.to_court }
  const same = !!c && c.now.date === row.from_date && c.now.start === String(row.from_start).slice(0, 5) && c.now.courtId === row.from_court && c.booking.status === 'confirmed'
  const { data: holds } = await admin.from('gift_card_uses').select('amount_cents').eq('booking_id', row.booking_id).eq('status', 'held')
  const held = ((holds ?? []) as any[]).reduce((t, h) => t + Number(h.amount_cents), 0)
  // Everything it was priced on still has to be true: where the booking is, the price, and the credit put aside for it.
  const priced = same && c.centsFor(to.courtId, to.date, to.start) <= row.card_cents + held
  const r = priced ? await applyChange(admin, c, to, { changeId, moveTo: 'wallet' }) : null
  if (c && r?.ok) {
    await admin.from('booking_changes').update({ status: 'done', done_at: new Date().toISOString(), card_left_cents: row.card_cents }).eq('id', changeId)
    await settleGift(admin, row.booking_id)
    return { done: true, courtName: c.courts.find(x => x.id === to.courtId)?.name ?? 'Court' }
  }
  await releaseGiftHolds(admin, row.booking_id)
  const refunded = paymentIntent ? await refundIntent(paymentIntent, row.booking_id) : false
  await admin.from('booking_changes').update({ status: 'refunded', done_at: new Date().toISOString() }).eq('id', changeId)
  if (!refunded) reportMoneyIssue('A payment to move a booking landed too late and could not be refunded', { bookingId: row.booking_id, changeId, paymentIntent })
  if (row.user_id) {
    const url = `/mybookings?open=${row.booking_id}`, message = refunded
      ? 'That time went before your payment did, so your booking has not moved and we have refunded you in full.'
      : 'That time went before your payment did, so your booking has not moved. We could not refund you automatically: please get in touch and we will sort it out.'
    try { await admin.from('notifications').insert({ user_id: row.user_id, type: withLink('booking_rescheduled', url), message }) } catch { /* best effort */ }
    await sendPushToUser(admin, row.user_id, { title: 'Your booking has not moved', body: message, url }).catch(() => {})
  }
  return { done: false, courtName: '' }
}

// Payment pages nobody finished: the credit put aside for them goes back to the wallet. Stripe closes the page after 32
// minutes. Run by the scheduled jobs.
export async function dropUnpaidChanges(admin: any, nowMs = Date.now()): Promise<number> {
  const { data, error } = await admin.from('booking_changes').update({ status: 'dropped' }).eq('status', 'waiting').is('stripe_payment_id', null).lt('created_at', new Date(nowMs - 40 * 60000).toISOString()).select('booking_id')
  if (error) return 0
  const { releaseGiftHolds } = await import('@/lib/gift-cards-server')
  for (const r of (data ?? []) as any[]) {
    // Not if they are paying for another change to the same booking right now.
    const { data: other } = await admin.from('booking_changes').select('id').eq('booking_id', r.booking_id).eq('status', 'waiting').limit(1)
    if (!other?.length) await releaseGiftHolds(admin, r.booking_id)
  }
  return (data ?? []).length
}
