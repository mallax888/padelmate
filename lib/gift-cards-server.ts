// Gift cards on the server: reading balances, holding and using credit on a booking, giving it back, and sending the
// card to the person it's for. The rules themselves are in lib/gift-cards.ts. Every read and write here uses the
// service client: players have no access to these tables (database change 053).
import { randomBytes } from 'node:crypto'
import { resend, emailFrom } from '@/lib/resend'
import { renderEmailShell, EMAIL_BRAND } from '@/lib/email-template'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { getVenue } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { reportMoneyIssue } from '@/lib/report'
import { GIFT_YEARS, addYears, giftBack, newGiftCode } from '@/lib/gift-cards'

export type GiftCardRow = {
  id: string; code: string; venue_slug: string; amount_cents: number; currency: string
  buyer_id: string | null; buyer_name: string | null; to_name: string; to_email: string; message: string | null
  send_on: string | null; status: string; paid_at: string | null; sent_at: string | null; expires_on: string | null
  redeemed_by: string | null; redeemed_at: string | null; created_at: string
}

// A database that hasn't had change 053 yet: gift cards simply aren't there, and nothing else should break.
export const giftTablesMissing = (error: any) => !!error && (error.code === '42P01' || error.code === 'PGRST205' || /gift_card/.test(String(error.message ?? '')) && /does not exist|schema cache/.test(String(error.message ?? '')))

// Clubs whose owner has switched gift cards off (Club settings). Empty before database change 054.
export async function giftClubsOff(admin: any): Promise<Set<string>> {
  const { data, error } = await admin.from('venue_settings').select('venue_slug').eq('gift_cards_on', false)
  return new Set(error ? [] : ((data ?? []) as any[]).map(r => r.venue_slug))
}

export const makeGiftCode = () => newGiftCode(n => randomBytes(n))

const usedOf = (uses: any[], cardId: string) =>
  uses.filter(u => u.gift_card_id === cardId && ['held', 'used', 'sent'].includes(u.status)).reduce((s, u) => s + Number(u.amount_cents), 0)

export type GiftBalance = { venueSlug: string; cents: number; cards: number; expiresOn: string | null }

// What each club's gift cards have left for this person (cards added to their account, paid, not expired).
// "Expired" is judged on each card's club's own date (a card lasts to the end of its last day there, not UTC's).
export async function giftBalances(admin: any, userId: string, nowMs = Date.now()): Promise<GiftBalance[]> {
  const { data: cards, error } = await admin.from('gift_cards').select('id, venue_slug, amount_cents, expires_on')
    .eq('redeemed_by', userId).eq('status', 'paid')
  if (error || !cards?.length) return []
  const live = (cards as any[]).filter(c => !c.expires_on || c.expires_on >= venueClock(c.venue_slug, nowMs).date)
  if (!live.length) return []
  const { data: uses } = await admin.from('gift_card_uses').select('gift_card_id, amount_cents, status').in('gift_card_id', live.map(c => c.id))
  const by = new Map<string, GiftBalance>()
  for (const c of live) {
    const left = Number(c.amount_cents) - usedOf(uses ?? [], c.id)
    if (left <= 0) continue
    const b = by.get(c.venue_slug) ?? { venueSlug: c.venue_slug, cents: 0, cards: 0, expiresOn: null }
    b.cents += left; b.cards += 1
    if (c.expires_on && (!b.expiresOn || c.expires_on < b.expiresOn)) b.expiresOn = c.expires_on
    by.set(c.venue_slug, b)
  }
  return Array.from(by.values())
}

export async function giftBalanceAt(admin: any, userId: string, venueSlug: string): Promise<number> {
  return (await giftBalances(admin, userId)).find(b => b.venueSlug === venueSlug)?.cents ?? 0
}

// Holds credit against a booking (see gift_hold in 053). Returns the cents held, 0 if none or no gift cards yet.
export async function holdGift(admin: any, userId: string, venueSlug: string, bookingId: string, dueCents: number): Promise<number> {
  const { data, error } = await admin.rpc('gift_hold', { p_user: userId, p_venue: venueSlug, p_booking: bookingId, p_due: dueCents })
  if (error) { if (!giftTablesMissing(error) && !/gift_hold/.test(error.message ?? '')) console.error('gift_hold failed', error); return 0 }
  return Number(data) || 0
}

// Gives back anything a booking holds but hasn't used (paying with credit switched off, or the payment never came).
export async function releaseGiftHolds(admin: any, bookingId: string): Promise<void> {
  const { error } = await admin.from('gift_card_uses').update({ status: 'released' }).eq('booking_id', bookingId).eq('status', 'held')
  if (error && !giftTablesMissing(error)) console.error('Could not release gift holds', bookingId, error)
}

// The booking is paid: what it held becomes used, and the booking records how much gift credit paid for it.
export async function settleGift(admin: any, bookingId: string): Promise<number> {
  const { data: uses, error } = await admin.from('gift_card_uses').update({ status: 'used' }).eq('booking_id', bookingId).eq('status', 'held').select('amount_cents')
  if (error) { if (!giftTablesMissing(error)) console.error('Could not settle gift credit', bookingId, error); return 0 }
  const { data: all } = await admin.from('gift_card_uses').select('amount_cents').eq('booking_id', bookingId).eq('status', 'used')
  const total = ((all ?? []) as any[]).reduce((s, u) => s + Number(u.amount_cents), 0)
  if ((uses ?? []).length) await admin.from('bookings').update({ gift_cents: total }).eq('id', bookingId)
  return total
}

// A cancelled booking: anything held goes straight back; what was used comes back by the club's rule (all of it,
// half, or none), the same as a card payment would.
export async function returnGift(admin: any, bookingId: string, outcome: 'full' | 'half' | 'none'): Promise<number> {
  await releaseGiftHolds(admin, bookingId)
  const { data: uses, error } = await admin.from('gift_card_uses').select('id, amount_cents').eq('booking_id', bookingId).eq('status', 'used')
  if (error || !uses?.length) return 0
  let back = 0
  for (const u of uses as any[]) {
    const cents = giftBack(Number(u.amount_cents), outcome)
    if (cents <= 0) continue
    const left = Number(u.amount_cents) - cents
    const { error: e } = await admin.from('gift_card_uses').update(left > 0 ? { amount_cents: left } : { status: 'released' }).eq('id', u.id).eq('status', 'used').eq('amount_cents', u.amount_cents)
    if (e) reportMoneyIssue('Gift credit could not be returned', { bookingId, useId: u.id, error: e.message })
    else back += cents
  }
  return back
}

// Part of what credit paid for a booking comes back (it moved to a cheaper time): onto the card it came from, so it keeps
// the date it runs out. Returns the cents given back.
export async function returnGiftPart(admin: any, bookingId: string, cents: number): Promise<number> {
  const { data: uses } = await admin.from('gift_card_uses').select('id, amount_cents').eq('booking_id', bookingId).eq('status', 'used').order('created_at', { ascending: false })
  let rest = cents
  for (const u of (uses ?? []) as any[]) {
    if (rest <= 0) break
    const part = Math.min(rest, Number(u.amount_cents)), left = Number(u.amount_cents) - part
    const { data } = await admin.from('gift_card_uses').update(left > 0 ? { amount_cents: left } : { status: 'released' }).eq('id', u.id).eq('status', 'used').eq('amount_cents', u.amount_cents).select('id').maybeSingle()
    if (data) rest -= part
  }
  const back = cents - rest
  if (back > 0) {
    const { data: now } = await admin.from('gift_card_uses').select('amount_cents').eq('booking_id', bookingId).eq('status', 'used')
    await admin.from('bookings').update({ gift_cents: ((now ?? []) as any[]).reduce((s, u) => s + Number(u.amount_cents), 0) }).eq('id', bookingId)
  }
  return back
}

// ── Sending the card ──

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const niceDate = (iso: string) => new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))

export function giftEmailHtml(card: GiftCardRow, appUrl: string): string {
  const venue = getVenue(card.venue_slug)
  const amount = formatPrice(card.amount_cents / 100, currencyForVenueSlug(card.venue_slug))
  const from = card.buyer_name?.trim() || 'A friend'
  const lime = '#d4f53c'
  const cardHtml = `
    <div style="margin:4px 0 18px;border-radius:16px;padding:22px 22px 18px;background:linear-gradient(140deg,#1d3f8d,#2f6fe0);color:#fff">
      <div style="font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;opacity:.8">PadelTech gift card</div>
      <div style="font-size:40px;font-weight:900;margin:8px 0 2px">${esc(amount)}</div>
      <div style="font-size:14px;font-weight:600;opacity:.9">to play at ${esc(venue.name)}</div>
      <div style="margin-top:16px;font-family:ui-monospace,Menlo,monospace;font-size:15px;font-weight:700;letter-spacing:.08em">${esc(card.code)}</div>
    </div>
    ${card.message ? `<div style="border-left:3px solid ${lime};padding:4px 0 4px 12px;margin:0 0 6px;color:${EMAIL_BRAND.text};font-size:15px;font-style:italic">“${esc(card.message)}”</div><div style="color:${EMAIL_BRAND.textMuted};font-size:13px;margin-bottom:6px">— ${esc(from)}</div>` : ''}
    <p style="color:${EMAIL_BRAND.textMuted};font-size:13px;margin:14px 0 0">Add it to your PadelTech account and it comes off your next booking at ${esc(venue.name)}. ${card.expires_on ? `Valid until ${niceDate(card.expires_on)}.` : 'Valid for 3 years.'}</p>`
  return renderEmailShell({
    heading: `${from} sent you padel 🎁`,
    intro: `Hi ${esc(card.to_name)}, here's ${esc(amount)} to play at ${esc(venue.name)}.`,
    extraHtml: cardHtml,
    ctaText: 'Add it to my account',
    ctaUrl: `${appUrl}/gift/redeem?code=${encodeURIComponent(card.code)}`,
    accentColor: lime,
    accentOn: '#10210a',
    footer: `PadelTech · ${venue.name}, ${venue.region}. No account yet? The button signs you up first.`,
  })
}

// Emails the card and marks it sent. Only one send ever wins: sent_at is claimed before the email goes.
export async function sendGiftCard(admin: any, card: GiftCardRow, appUrl: string): Promise<boolean> {
  const { data: claimed } = await admin.from('gift_cards').update({ sent_at: new Date().toISOString() }).eq('id', card.id).is('sent_at', null).eq('status', 'paid').select('id').maybeSingle()
  if (!claimed) return false
  try {
    const from = card.buyer_name?.trim() || 'A friend'
    const result: any = await resend.emails.send({ from: emailFrom(), to: card.to_email, subject: `${from} sent you padel at ${getVenue(card.venue_slug).name} 🎁`, html: giftEmailHtml(card, appUrl) })
    if (result?.error) console.error('Gift card email was refused', card.id, result.error)
    return true
  } catch (err) {
    // Put it back so the next run tries again.
    await admin.from('gift_cards').update({ sent_at: null }).eq('id', card.id)
    console.error('Gift card email failed', card.id, err)
    return false
  }
}

// Is a card due to go out now? On its day from 7 am at the club (Christmas morning means morning), or straight away.
export function giftDue(card: Pick<GiftCardRow, 'send_on' | 'venue_slug'>, nowMs: number): boolean {
  if (!card.send_on) return true
  const clock = venueClock(card.venue_slug, nowMs)
  return clock.date > card.send_on || (clock.date === card.send_on && clock.hour >= 7)
}

// Sends every paid card whose day has come. Run by the scheduled jobs.
export async function sendDueGiftCards(admin: any, appUrl: string, nowMs = Date.now()): Promise<number> {
  const { data, error } = await admin.from('gift_cards').select('*').eq('status', 'paid').is('sent_at', null).limit(200)
  if (error) return 0
  let sent = 0
  for (const card of (data ?? []) as GiftCardRow[]) if (giftDue(card, nowMs) && await sendGiftCard(admin, card, appUrl)) sent++
  return sent
}

// The webhook: the card is paid. Valid for 3 years from today. Returns the card the first time only.
export async function markGiftPaid(admin: any, giftCardId: string, paymentIntent: string | null): Promise<GiftCardRow | null> {
  const now = new Date()
  // Three years from the day it was paid at its club (NZ law: at least 3 years), not from the UTC date, which is a day
  // earlier every New Zealand morning.
  const { data: card } = await admin.from('gift_cards').select('venue_slug').eq('id', giftCardId).maybeSingle()
  const paidDay = card?.venue_slug ? venueClock(card.venue_slug, now.getTime()).date : now.toISOString().slice(0, 10)
  const { data } = await admin.from('gift_cards').update({
    status: 'paid', paid_at: now.toISOString(), stripe_payment_id: paymentIntent, expires_on: addYears(paidDay, GIFT_YEARS),
  }).eq('id', giftCardId).eq('status', 'unpaid').select('*').maybeSingle()
  return (data as GiftCardRow) ?? null
}
