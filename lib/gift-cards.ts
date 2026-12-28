// Gift cards: the rules, with no database (lib/gift-cards-server.ts does the reading and writing). Client-safe.

export const GIFT_AMOUNTS = [25, 50, 100, 150] as const
export const GIFT_MIN = 5
export const GIFT_MAX = 1000
export const GIFT_YEARS = 3 // NZ law: a gift card lasts at least 3 years
// Stripe won't take a card payment under 50 cents, so the rest after gift credit is never left smaller than that.
export const MIN_CARD_CENTS = 50

// No letters that read like numbers (O, I, L) or numbers like letters (0, 1).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function newGiftCode(random: (n: number) => Uint8Array): string {
  const bytes = random(8)
  const chars = Array.from(bytes, b => ALPHABET[b % ALPHABET.length])
  return `PM-${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`
}
export const normalGiftCode = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  // The code itself can start with PM too, so only a 10-character entry has the PM in front taken off.
  const body = s.length === 10 && s.startsWith('PM') ? s.slice(2) : s
  return /^[A-Z0-9]{8}$/.test(body) ? `PM-${body.slice(0, 4)}-${body.slice(4)}` : null
}

// Phone keyboards often put a comma or a space in an email ("jo@hotmail,com"). Fix those before checking it.
export const tidyEmail = (raw: string): string => raw.trim().toLowerCase().replace(/\s+/g, '').replace(/,/g, '.').replace(/\.{2,}/g, '.')

export function validGiftAmount(dollars: unknown): number | null {
  const n = typeof dollars === 'string' ? Number(dollars) : dollars
  if (typeof n !== 'number' || !Number.isFinite(n)) return null
  const whole = Math.round(n)
  return whole === n && whole >= GIFT_MIN && whole <= GIFT_MAX ? whole : null
}

export const addYears = (isoDate: string, years: number) => {
  const [y, m, d] = isoDate.split('-').map(Number)
  const t = new Date(Date.UTC(y + years, m - 1, d))
  return t.toISOString().slice(0, 10)
}

// How much gift credit goes on a payment: all of it if it covers the price, otherwise as much as leaves at least
// MIN_CARD_CENTS to pay by card.
export function giftToApply(balanceCents: number, dueCents: number): number {
  if (balanceCents <= 0 || dueCents <= 0) return 0
  if (balanceCents >= dueCents) return dueCents
  return Math.max(0, Math.min(balanceCents, dueCents - MIN_CARD_CENTS))
}

// What comes back to the card when a booking it paid for is cancelled: the club's rule, like a card payment.
export const giftBack = (usedCents: number, outcome: 'full' | 'half' | 'none'): number =>
  outcome === 'full' ? usedCents : outcome === 'half' ? Math.round(usedCents / 2) : 0

// Christmas: the Home card shows from 1 to 25 December, and "Christmas morning" is a send day until then.
export const christmasFor = (today: string): string | null => {
  const [y, m, d] = today.split('-').map(Number)
  return m === 12 && d <= 25 ? `${y}-12-25` : null
}

// The owner's Reports tiles: what was sold and used in a period, and what is still owed as court time (paid for, not
// yet played, not expired). Days are the club's own; paidOn and usedOn are dates (YYYY-MM-DD).
export type GiftSoldCard = { id: string; cents: number; paidOn: string; expiresOn: string | null }
export type GiftUseRow = { cardId: string; cents: number; status: string; usedOn: string; bookingId: string | null }
export function giftReport(cards: GiftSoldCard[], uses: GiftUseRow[], range: { from: string; to: string }, today: string) {
  const inRange = (d: string) => d >= range.from && d <= range.to
  const sold = cards.filter(c => inRange(c.paidOn))
  const used = uses.filter(u => u.status === 'used' && inRange(u.usedOn))
  const spent = new Map<string, number>()
  for (const u of uses) if (u.status === 'used' || u.status === 'held' || u.status === 'sent') spent.set(u.cardId, (spent.get(u.cardId) ?? 0) + u.cents)
  const owed = cards.filter(c => !c.expiresOn || c.expiresOn >= today).reduce((s, c) => s + Math.max(0, c.cents - (spent.get(c.id) ?? 0)), 0)
  return {
    soldCents: sold.reduce((s, c) => s + c.cents, 0), soldCount: sold.length,
    usedCents: used.reduce((s, u) => s + u.cents, 0), usedBookings: new Set(used.map(u => u.bookingId ?? u.cardId)).size,
    owedCents: owed,
  }
}
