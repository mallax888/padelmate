// Courtside: help for a club when something goes wrong during play. The rules only, with no database and no screens yet.
//   courtOut    a court is out of action: a new home for every game on it
//   ringNext    nobody has answered: whose phone rings now
//   rightNow    is it us? What the app can see about bookings, card payments and alerts at this moment
import { dayHours, toMinutes, type WeekHours } from '@/lib/venue-hours'

export type Game = { id: string; court_id: string; date: string; start_time: string; end_time: string; status: string }
export type Court = { id: string; type?: string | null }
export type NewHome = { id: string; court: string | null; start: number; shift: number } // court null: nowhere to go. shift in minutes, + is later

const LIMIT = 60 // a game never moves by more than an hour without someone choosing it
const span = (g: Game): [number, number] => { const a = toMinutes(g.start_time), b = toMinutes(g.end_time); return [a, b > a ? b : 1440] }

// Every game still to come on the broken court, given the best spot that is left: the same time first (same kind of court
// first), then as small a move as possible, later before earlier. A game being played now isn't moved: that is for the
// people standing there. Games are placed so that one never takes the last same-time spot another could have used.
export function courtOut(i: { court: string; courts: Court[]; games: Game[]; week: WeekHours | null | undefined; date: string; nowMin: number }): NewHome[] {
  const kind = i.courts.find(c => c.id === i.court)?.type, others = i.courts.filter(c => c.id !== i.court).sort((a, b) => Number(b.type === kind) - Number(a.type === kind))
  const day = i.games.filter(g => g.date === i.date && g.status !== 'cancelled'), hours = dayHours(i.week, i.date)
  const homeless = day.filter(g => g.court_id === i.court && g.status !== 'blocked' && span(g)[0] >= i.nowMin).sort((a, b) => span(a)[0] - span(b)[0])
  const busy = day.filter(g => g.court_id !== i.court).map(g => ({ court: g.court_id, from: span(g)[0], to: span(g)[1] })), out = new Map<string, NewHome>()
  const place = (g: Game, shift: number): boolean => {
    const [a, b] = span(g), from = a + shift, to = b + shift
    if (!hours || from < Math.max(i.nowMin, toMinutes(hours.open)) || to > toMinutes(hours.close)) return false
    const c = others.find(o => !busy.some(x => x.court === o.id && x.from < to && x.to > from))
    if (!c) return false
    busy.push({ court: c.id, from, to }); out.set(g.id, { id: g.id, court: c.id, start: from, shift })
    return true
  }
  for (const shift of [0, 30, -30, LIMIT, -LIMIT]) for (const g of homeless) if (!out.has(g.id)) place(g, shift)
  return homeless.map(g => out.get(g.id) ?? { id: g.id, court: null, start: span(g)[0], shift: 0 })
}

// Who is on call: people in order, each with the hours they can be rung (club time). No hours means any time.
export type Helper = { id: string; name: string; days?: number[]; from?: number; to?: number } // days 0 = Sunday; from/to in minutes, may cross midnight
export type Rung = { id: string; at: number }
export const WAIT_MIN = 5
export const canRing = (h: Helper, day: number, min: number): boolean => {
  const from = h.from ?? 0, to = h.to ?? 1440, over = from >= to
  const on = (d: number) => !h.days || h.days.includes(d)
  return over ? (min >= from && on(day)) || (min < to && on((day + 6) % 7)) : on(day) && min >= from && min < to
}
// Rings one person at a time, five minutes apart, until someone says "I've got it". Once everyone has been rung it goes
// round again, so a call is never quietly dropped. Nobody on call: 'nobody', which the club is told straight away.
export function ringNext(i: { helpers: Helper[]; rung: Rung[]; taken: boolean; nowMs: number; day: number; min: number }): { ring: Helper } | { wait: number } | 'done' | 'nobody' {
  if (i.taken) return 'done'
  const ready = i.helpers.filter(h => canRing(h, i.day, i.min))
  if (!ready.length) return 'nobody'
  const last = i.rung.reduce((m, r) => Math.max(m, r.at), 0), left = last + WAIT_MIN * 60000 - i.nowMs
  if (i.rung.length && left > 0) return { wait: left }
  const times = (h: Helper) => i.rung.filter(r => r.id === h.id).length
  return { ring: ready.reduce((a, b) => (times(b) < times(a) ? b : a)) }
}

// "Right now": three dots a manager can trust. Only what we can really see; when we can't tell, it says so.
export type Sign = { key: 'bookings' | 'payments' | 'alerts'; state: 'ok' | 'trouble' | 'unknown'; text: string }
export function rightNow(i: { databaseOk: boolean; jobsRanMinAgo: number | null; paid: number; failed: number; alertsSent: number; alertsFailed: number }): Sign[] {
  const tries = i.paid + i.failed
  return [
    { key: 'bookings', ...(i.databaseOk ? { state: 'ok' as const, text: 'Working' } : { state: 'trouble' as const, text: 'Not working. We know' }) },
    // One declined card is a card. Several people failing with hardly anyone getting through is us (or the bank).
    { key: 'payments', ...(i.failed >= 3 && i.failed > i.paid * 2 ? { state: 'trouble' as const, text: `${i.failed} of the last ${tries} failed` } : tries === 0 ? { state: 'unknown' as const, text: 'None in the last hour' } : { state: 'ok' as const, text: 'Working' }) },
    { key: 'alerts', ...(i.jobsRanMinAgo === null || i.jobsRanMinAgo > 60 ? { state: 'trouble' as const, text: 'Running late' } : i.alertsFailed >= 3 && i.alertsFailed > i.alertsSent ? { state: 'trouble' as const, text: 'Some not arriving' } : { state: 'ok' as const, text: 'Working' }) },
  ]
}
