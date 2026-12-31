// The card money the person who booked has in a booking. Usually one payment; more once they have paid to move it to a
// dearer time. Every refund comes out of these, so nothing can be given back twice.
import { amountPaidCents, refundIntent, refundPartial } from '@/lib/cancellation'

export type Money = { intent: string; cents: number; whole: boolean; changeId: string | null }

const fromChanges = (rows: any): Money[] => ((rows ?? []) as any[]).filter(c => c.stripe_payment_id).map(c => ({ intent: c.stripe_payment_id, cents: Number(c.card_left_cents), whole: false, changeId: c.id }))

// Newest first, so a refund for moving back comes off what was paid to move.
export async function cardMoney(admin: any, booking: { id: string; stripe_payment_id: string | null }, fallbackDollars: number): Promise<Money[]> {
  // paid_cents: this booking's own part of its payment, when that isn't all of it (a week paid as part of several, or
  // some of it already given back). Empty means the whole payment is still in it.
  const [{ data: changes }, { data: row }] = await Promise.all([
    admin.from('booking_changes').select('id, stripe_payment_id, card_left_cents').eq('booking_id', booking.id).eq('status', 'done').gt('card_left_cents', 0).order('done_at', { ascending: false }),
    booking.stripe_payment_id ? admin.from('bookings').select('paid_cents').eq('id', booking.id).maybeSingle() : Promise.resolve({ data: null }),
  ])
  // Paid for with wallet credit: only what was paid by card to move it.
  if (!booking.stripe_payment_id) return fromChanges(changes)
  const part = row?.paid_cents == null ? null : Number(row.paid_cents)
  const list = fromChanges(changes)
  const own = part ?? await amountPaidCents(booking.stripe_payment_id, fallbackDollars)
  if (own > 0) list.push({ intent: booking.stripe_payment_id, cents: own, whole: part === null, changeId: null })
  return list
}

// Back to the card it came from. `key` makes a retried call a no-op rather than a second refund.
export async function refundMoney(m: Money, cents: number, key: string): Promise<boolean> {
  if (cents <= 0) return true
  if (m.whole && cents === m.cents) return refundIntent(m.intent, key)
  return refundPartial(m.intent, cents, `${key}-${m.changeId ?? 'own'}`)
}

// Takes `cents` out of what's left in the booking and says where from. The caller gives it back, or keeps it as credit.
export async function takeMoney(admin: any, bookingId: string, money: Money[], cents: number): Promise<{ from: Money; cents: number }[]> {
  const out: { from: Money; cents: number }[] = []
  let rest = cents
  for (const m of money) {
    const part = Math.min(rest, m.cents)
    if (part <= 0) break
    if (m.changeId) await admin.from('booking_changes').update({ card_left_cents: m.cents - part }).eq('id', m.changeId)
    else await admin.from('bookings').update({ paid_cents: m.cents - part }).eq('id', bookingId)
    out.push({ from: m, cents: part }); rest -= part
  }
  return out
}
