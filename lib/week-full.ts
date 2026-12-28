// How full a club's week is, court by court and day by day (the Board's Week view): pure functions, no server imports.
// "Open" always means time that can still be sold: inside opening hours, not blocked, and not already gone by.
import { dayHours, toMinutes, type WeekHours } from '@/lib/venue-hours'

export type WeekBooking = { court_id: string; date: string; start_time: string; end_time: string; status: string }
export type Part = { from: number; to: number; kind: 'booked' | 'blocked' | 'open' | 'gone' }
export type WeekCell = {
  state: 'closed' | 'blocked' | 'full' | 'part'
  games: number; unpaid: number
  parts: Part[]
  gaps: { from: number; to: number }[] // still to be sold, half an hour or longer
  openMin: number; bookedMin: number; canSellMin: number // canSell: opening hours less blocked time
}
const SHORTEST = 30 // the shortest game a player can book
const endOf = (b: WeekBooking) => { const s = toMinutes(b.start_time), e = toMinutes(b.end_time); return e > s ? e : 1440 }

export function weekCell(all: WeekBooking[], week: WeekHours | null | undefined, i: { courtId: string; date: string; today: string; nowMin: number }): WeekCell {
  const rows = all.filter(b => b.court_id === i.courtId && b.date === i.date && b.status !== 'cancelled')
  const games = rows.filter(b => b.status !== 'blocked').length, unpaid = rows.filter(b => b.status === 'pending').length
  const h = dayHours(week, i.date), none = { games, unpaid, parts: [], gaps: [], openMin: 0, bookedMin: 0, canSellMin: 0 }
  if (!h) return { state: 'closed', ...none }
  const open = toMinutes(h.open), close = toMinutes(h.close)
  const spans = rows.map(b => ({ from: Math.max(open, toMinutes(b.start_time)), to: Math.min(close, endOf(b)), kind: b.status === 'blocked' ? 'blocked' as const : 'booked' as const })).filter(s => s.to > s.from).sort((a, b) => a.from - b.from)
  // Time that has gone can't be sold: all of a past day, and today up to the next half hour.
  const soldFrom = i.date < i.today ? close : i.date > i.today ? open : Math.min(close, Math.max(open, Math.ceil(i.nowMin / 30) * 30))
  const parts: Part[] = [], free = (a: number, b: number) => {
    if (b <= a) return
    if (a < soldFrom) parts.push({ from: a, to: Math.min(b, soldFrom), kind: 'gone' })
    if (b > soldFrom) parts.push({ from: Math.max(a, soldFrom), to: b, kind: 'open' })
  }
  let at = open
  for (const s of spans) { free(at, s.from); const from = Math.max(at, s.from); if (s.to > from) { parts.push({ from, to: s.to, kind: s.kind }); at = s.to } }
  free(at, close)
  const sum = (k: Part['kind']) => parts.filter(p => p.kind === k).reduce((t, p) => t + p.to - p.from, 0)
  const gaps = parts.filter(p => p.kind === 'open' && p.to - p.from >= SHORTEST).map(({ from, to }) => ({ from, to }))
  const bookedMin = sum('booked'), canSellMin = close - open - sum('blocked')
  const holes = parts.some(p => (p.kind === 'open' || p.kind === 'gone') && p.to - p.from >= SHORTEST)
  return { state: canSellMin <= 0 ? 'blocked' : !holes && games > 0 ? 'full' : 'part', games, unpaid, parts, gaps, openMin: gaps.reduce((t, g) => t + g.to - g.from, 0), bookedMin, canSellMin }
}

export type WeekSummary = { pct: number; games: number; openMin: number; title: string; line: string; tight: boolean }
export const hoursText = (min: number) => { const h = Math.round(min / 6) / 10; return `${h.toLocaleString('en-NZ')} ${h === 1 ? 'hour' : 'hours'}` }

export function weekSummary(cells: WeekCell[], i: { first: string; last: string; today: string }): WeekSummary {
  const add = (f: (c: WeekCell) => number) => cells.reduce((t, c) => t + f(c), 0)
  const games = add(c => c.games), booked = add(c => c.bookedMin), can = add(c => c.canSellMin), openMin = add(c => c.openMin)
  const sellable = cells.filter(c => c.state === 'full' || c.state === 'part'), full = sellable.length > 0 && sellable.every(c => c.state === 'full')
  // Never "100%" while anything was or is empty.
  const pct = can <= 0 ? 0 : full ? 100 : Math.min(99, Math.floor((100 * booked) / can))
  const over = i.last < i.today, now = i.first <= i.today && !over, when = now ? ' this week' : ''
  const n = `${games.toLocaleString('en-NZ')} ${games === 1 ? 'game' : 'games'}${when}`
  const tight = !over && !full && pct >= 85 && openMin > 0
  if (sellable.length === 0) return { pct: 0, games, openMin: 0, title: 'Closed', line: 'No courts open to book', tight: false }
  if (full) return { pct, games, openMin, title: 'Full house', line: over ? `${n}, every court, every hour` : `${n}. Nothing left to sell.`, tight: false }
  if (over) return { pct, games, openMin, title: `${pct}% booked`, line: `${n} in the week`, tight: false }
  if (openMin === 0) return { pct, games, openMin, title: 'Full from here', line: `${n}. Nothing left to sell.`, tight: false }
  if (tight) return { pct, games, openMin, title: 'Nearly full', line: `${n}. ${hoursText(openMin)} left.`, tight }
  return { pct, games, openMin, title: games === 0 ? 'No games yet' : `${pct}% booked`, line: games === 0 ? `${hoursText(openMin)} to sell` : `${n}. ${hoursText(openMin)} still open.`, tight: false }
}
