// Padel Wallet: the rules, with no database (lib/wallet-server.ts does the reading and writing). Client-safe.
export const CREDIT_YEARS = 1 // money back from a cancelled or changed game
export const PACK_YEARS = 3   // paid for, so at least as long as a gift card (NZ law)
export const MAX_PACKS = 5
export const PACK_MIN = 10
export const PACK_MAX = 1000

export type Pack = { id: string; payCents: number; creditCents: number }
export type PackInput = { pay: number; get: number; on: boolean }
// What the settings start with, switched off: the club decides.
export const STARTER_PACKS: PackInput[] = [{ pay: 50, get: 53, on: false }, { pay: 100, get: 110, on: false }, { pay: 200, get: 230, on: false }]

export function checkPacks(raw: unknown): { value: PackInput[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'Packs are missing.' }
  if (raw.length > MAX_PACKS) return { error: `A club can have up to ${MAX_PACKS} packs.` }
  const out: PackInput[] = []
  for (const r of raw as any[]) {
    const pay = Number(r?.pay), get = Number(r?.get)
    if (!Number.isInteger(pay) || pay < PACK_MIN || pay > PACK_MAX) return { error: `The price of a pack is a whole number from ${PACK_MIN} to ${PACK_MAX}.` }
    if (!Number.isInteger(get) || get < pay) return { error: `A pack has to give at least what it costs (${pay}).` }
    if (get > pay * 1.5) return { error: `That gives away more than half as much again. The most for ${pay} is ${Math.floor(pay * 1.5)}.` }
    if (out.some(p => p.pay === pay)) return { error: `Two packs cost ${pay}. Give each its own price.` }
    out.push({ pay, get, on: r?.on === true })
  }
  return { value: out.sort((a, b) => a.pay - b.pay) }
}

// A booking moves to a time with another price: who pays or gets back what, in cents. Friends still to pay simply owe
// their share of the new price. Friends who have paid never pay more for a move they didn't make (the booker covers it),
// and get their part of the saving back. The booker has the rest.
export type OtherShare = { id: string; cents: number; paid: boolean }
export function shareMove(oldCents: number, newCents: number, others: OtherShare[]): { bookerCents: number; others: { id: string; cents: number; backCents: number }[] } {
  const change = newCents - oldCents, people = others.length + 1
  if (change === 0) return { bookerCents: 0, others: others.map(o => ({ id: o.id, cents: o.cents, backCents: 0 })) }
  let booker = change
  const next = others.map(o => {
    if (!o.paid) { booker -= Math.round(newCents / people) - Math.round(oldCents / people); return { id: o.id, cents: Math.round(newCents / people), backCents: 0 } }
    const back = change < 0 ? Math.min(o.cents, Math.round(-change / people)) : 0
    booker += back
    return { id: o.id, cents: o.cents - back, backCents: back }
  })
  // Stripe can't take less than 50 cents, and it isn't worth asking for.
  return { bookerCents: booker > 0 && booker < 50 ? 0 : booker, others: next }
}

// "$10 more", "$20 back", "Same price". `money` formats dollars.
export const changeWords = (cents: number, money: (dollars: number) => string): string =>
  cents === 0 ? 'Same price' : cents > 0 ? `${money(cents / 100)} more` : `${money(-cents / 100)} back`

// Whole dollars without the .00 ("$20"), anything else to the cent ("$12.50").
export const shortMoney = (formatted: string): string => formatted.replace(/\.00$/, '')
