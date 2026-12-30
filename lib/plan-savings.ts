// The last 30 days at a member's club: what they paid for their games, what their plan took off, and whether another plan
// would have cost less. Every booking carries the discount it really got, so a month that began on Casual is right too.
import type { Plan } from '@/lib/plan-rules'

export type MonthGame = { price: number; discount: number } // discount as a fraction: 0.15
export type SavingsLine = {
  count: number          // games in the period
  paid: number           // what they paid for them
  saved: number          // what the plan took off
  currentCost: number    // what they paid, plus their plan's fee
  best: { key: string; name: string; cost: number; saving: number } | null // the cheapest other plan, if it would have saved money
}
const round2 = (n: number) => Math.round(n * 100) / 100

export function planSavings(rows: MonthGame[], current: Plan, plans: Plan[]): SavingsLine | null {
  const games = rows.filter(g => Number.isFinite(g.price) && g.price > 0)
  if (games.length === 0) return null
  const paid = round2(games.reduce((n, g) => n + g.price, 0))
  const normal = games.reduce((n, g) => n + (g.discount > 0 && g.discount < 1 ? g.price / (1 - g.discount) : g.price), 0)
  const currentCost = round2(paid + current.price)
  let best: SavingsLine['best'] = null
  for (const p of plans) {
    if (p.key === current.key || !p.active) continue
    const cost = round2(normal * (1 - p.discountPercent / 100) + p.price), saving = round2(currentCost - cost)
    if (saving > 0 && (!best || cost < best.cost)) best = { key: p.key, name: p.name, cost, saving }
  }
  return { count: games.length, paid, saved: round2(normal - paid), currentCost, best }
}
