// A card booking is held for its booker while they pay. If they leave the payment page, it stays held for
// UNPAID_HOLD_MINUTES from when it was made, then the release job lets the court go. Pure: My bookings, Home and the
// release job share it.
export const UNPAID_HOLD_MINUTES = 20

type HoldBooking = { status?: string | null; payment_method?: string | null; stripe_payment_id?: string | null; pay_by?: string | null; created_at?: string | null }

// The booker started paying by card and hasn't finished (a held week of a weekly regular has a pay_by instead).
export const paymentUnfinished = (b: HoldBooking): boolean =>
  b.status === 'confirmed' && b.payment_method === 'card' && !b.stripe_payment_id && !b.pay_by

// When the hold ends, and whole minutes left (0 once it has passed; the court goes when the release job next runs).
export function holdLeft(b: HoldBooking, nowMs: number): { untilMs: number; minutes: number } | null {
  if (!paymentUnfinished(b) || !b.created_at) return null
  const made = Date.parse(b.created_at)
  if (!Number.isFinite(made)) return null
  const untilMs = made + UNPAID_HOLD_MINUTES * 60_000
  return { untilMs, minutes: Math.max(0, Math.ceil((untilMs - nowMs) / 60_000)) }
}
