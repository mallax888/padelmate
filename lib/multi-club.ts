// One login, several clubs (072): pure rules, no database. The club someone is looking at is their
// profiles.managed_venue_slug; club_access lists every club they may switch to.

export type ClubRow = { slug: string; name: string }
export type Ranked = { slug: string; name: string; money: number; prevMoney: number; change: number | null; full: number | null; games: number; currency: string }

// May this person switch to that club? Only a team member, only to a club on their list.
export function canSwitch(role: string | null | undefined, access: string[], slug: unknown): slug is string {
  return (role === 'admin' || role === 'staff') && typeof slug === 'string' && access.includes(slug)
}

// The clubs a manager runs after an investor changes the switches: the investor only touches clubs they run
// themselves, so a manager's other clubs (under someone else) stay as they are. Never empty.
export function nextManagerClubs(current: string[], investorClubs: string[], wanted: string[]): { ok: true; clubs: string[] } | { ok: false; error: string } {
  const mine = new Set(investorClubs)
  const keep = current.filter(s => !mine.has(s))
  const add = Array.from(new Set(wanted.filter(s => mine.has(s))))
  const clubs = [...keep, ...add]
  if (!clubs.length) return { ok: false, error: 'A manager needs at least one club. To take away all of them, use Remove from team.' }
  return { ok: true, clubs }
}

// Leaderboard (A1): most money first; the top club is marked only when there's more than one with money.
export function rankClubs(rows: Ranked[]): (Ranked & { top: boolean })[] {
  const sorted = [...rows].sort((a, b) => b.money - a.money || a.name.localeCompare(b.name))
  const withMoney = sorted.filter(r => r.money > 0).length
  return sorted.map((r, i) => ({ ...r, top: i === 0 && withMoney > 1 }))
}

// Totals by currency, so clubs in two countries are never added together.
export function totalsByCurrency(rows: Ranked[]): { currency: string; money: number; prevMoney: number; change: number | null }[] {
  const by = new Map<string, { money: number; prevMoney: number }>()
  for (const r of rows) { const t = by.get(r.currency) ?? { money: 0, prevMoney: 0 }; t.money += r.money; t.prevMoney += r.prevMoney; by.set(r.currency, t) }
  return Array.from(by.entries()).map(([currency, t]) => ({ currency, money: Math.round(t.money * 100) / 100, prevMoney: Math.round(t.prevMoney * 100) / 100, change: t.prevMoney > 0 ? Math.round((t.money - t.prevMoney) / t.prevMoney * 100) : null }))
}

// What "Copy <club>'s set-up" brings across.
export const COPY_ITEMS = ['Court prices', 'Opening hours', 'Cancellation rule', 'Memberships', 'Weekly games'] as const

// The new club's courts, copied from the source club's: names Court 1..n, each like the source's court in the same
// place (the last one repeated when the new club has more).
export function copyCourts<T extends { type?: any; sport?: any; surface?: any; is_indoor?: any; price_per_hour?: any; price_per_hour_peak?: any }>(source: T[], count: number) {
  const n = Math.max(0, Math.min(30, Math.floor(count)))
  if (!source.length) return []
  return Array.from({ length: n }, (_, i) => {
    const s = source[Math.min(i, source.length - 1)]
    return { name: `Court ${i + 1}`, type: s.type ?? null, sport: s.sport ?? null, surface: s.surface ?? null, is_indoor: !!s.is_indoor, price_per_hour: s.price_per_hour ?? null, price_per_hour_peak: s.price_per_hour_peak ?? null, is_active: true }
  })
}
