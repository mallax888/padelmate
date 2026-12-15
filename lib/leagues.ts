// League rules with no database (so they can be unit tested): who plays whom each round, divisions by level, fitting
// the matches onto the league night's courts, the table, and when an unplayed match becomes a draw.
// The server side is lib/leagues-server.ts.

export const POINTS = { win: 3, draw: 1, loss: 0 } as const
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

// Every pair plays every other pair once (the circle method). With an odd number one pair sits out each round.
export function roundRobin<T>(teams: T[]): [T, T][][] {
  const list: (T | null)[] = [...teams]
  if (list.length < 2) return []
  if (list.length % 2) list.push(null)
  const n = list.length
  const rounds: [T, T][][] = []
  for (let r = 0; r < n - 1; r++) {
    const round: [T, T][] = []
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i]
      if (a !== null && b !== null) round.push(r % 2 ? [b, a] : [a, b])
    }
    rounds.push(round)
    list.splice(1, 0, list.pop() as T | null) // keep the first fixed, turn the rest
  }
  return rounds
}

// Divisions by level: strongest pairs together. A short last division (under 3 pairs) joins the one above.
export function divisionsByLevel<T extends { level: number }>(teams: T[], size: number): T[][] {
  const sorted = [...teams].sort((a, b) => b.level - a.level)
  const out: T[][] = []
  for (let i = 0; i < sorted.length; i += size) out.push(sorted.slice(i, i + size))
  if (out.length > 1 && out[out.length - 1].length < 3) { const last = out.pop()!; out[out.length - 1].push(...last) }
  return out
}

// The dates the league is played: the first league night on or after the start date, then weekly.
export function nights(startsOn: string, night: number, count: number): string[] {
  const [y, m, d] = startsOn.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  while (t.getUTCDay() !== night) t.setUTCDate(t.getUTCDate() + 1)
  const out: string[] = []
  for (let i = 0; i < count; i++) { out.push(t.toISOString().slice(0, 10)); t.setUTCDate(t.getUTCDate() + 7) }
  return out
}

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
const toTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`

// Start times on a league night: back to back from the start until the last game would finish by the end.
export function slotsOf(start: string, end: string, matchMinutes: number): string[] {
  const out: string[] = []
  for (let t = toMin(start); t + matchMinutes <= toMin(end); t += matchMinutes) out.push(toTime(t))
  return out
}
export const endOf = (start: string, matchMinutes: number) => toTime(toMin(start) + matchMinutes)

export type Placed<M> = M & { date: string; start: string; court: string }
// Fit each round's matches onto that night's free courts and times. `busy(date, court, start)` says a court is taken.
// Returns the matches placed, or the first night that hasn't enough room.
export function place<M>(roundsOfMatches: M[][], dates: string[], slots: string[], courts: string[], busy: (date: string, court: string, start: string) => boolean):
  { ok: true; placed: Placed<M>[] } | { ok: false; date: string; need: number; room: number } {
  const placed: Placed<M>[] = []
  for (let r = 0; r < roundsOfMatches.length; r++) {
    const date = dates[r]
    const free: { start: string; court: string }[] = []
    for (const start of slots) for (const court of courts) if (!busy(date, court, start)) free.push({ start, court })
    const need = roundsOfMatches[r].length
    if (free.length < need) return { ok: false, date, need, room: free.length }
    roundsOfMatches[r].forEach((m, i) => placed.push({ ...m, date, ...free[i] }))
  }
  return { ok: true, placed }
}

export type Row = { team: string; p: number; w: number; d: number; l: number; pts: number }
// The table: played, won, drawn, lost and points (3 a win, 1 a draw), best first; level on points goes to more wins.
export function standings(teams: string[], matches: { team1: string; team2: string; winner: string | null }[], order: (a: string, b: string) => number = () => 0): Row[] {
  const rows = new Map(teams.map(t => [t, { team: t, p: 0, w: 0, d: 0, l: 0, pts: 0 }]))
  for (const m of matches) {
    if (!m.winner) continue
    const a = rows.get(m.team1), b = rows.get(m.team2)
    if (!a || !b) continue
    a.p++; b.p++
    if (m.winner === 'draw') { a.d++; b.d++; a.pts += POINTS.draw; b.pts += POINTS.draw }
    else if (m.winner === '1') { a.w++; b.l++; a.pts += POINTS.win }
    else { b.w++; a.l++; b.pts += POINTS.win }
  }
  return Array.from(rows.values()).sort((x, y) => y.pts - x.pts || y.w - x.w || order(x.team, y.team))
}

// An unplayed match becomes a draw once the Sunday after it has passed, so the table keeps moving.
export function drawAfter(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  const toSunday = (7 - t.getUTCDay()) % 7
  t.setUTCDate(t.getUTCDate() + toSunday + 1) // the Monday after: the Sunday has fully gone
  return t.toISOString().slice(0, 10)
}

// How many rounds a division of this many pairs plays.
export const roundsFor = (pairs: number) => (pairs < 2 ? 0 : pairs % 2 ? pairs : pairs - 1)
