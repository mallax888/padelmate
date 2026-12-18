// Find me a game: the rules, kept pure so they can be tested on their own.
//
// A request says when someone is free (a day and a part of it: morning, afternoon, evening), at which clubs, and
// friendly or competitive. Four requests that share a free time, a club and a game type, with levels close enough,
// make a game; the server then looks for a court and holds it.

export type Part = 'morning' | 'afternoon' | 'evening'
export type Kind = 'friendly' | 'competitive'
export type Slot = { date: string; part: Part }
export type Req = { id: string; userId: string; level: number; kind: Kind; venues: string[]; slots: Slot[]; createdAt: string }
export type Group = { venue: string; date: string; part: Part; kind: Kind; players: Req[] }

export const PARTS: Part[] = ['morning', 'afternoon', 'evening']
export const PART_LABEL: Record<Part, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' }
// Start times considered for each part of the day (a 90-minute game fits inside, before the club closes).
export const PART_WINDOW: Record<Part, { from: string; to: string }> = {
  morning: { from: '07:00', to: '12:00' },
  afternoon: { from: '12:00', to: '17:00' },
  evening: { from: '17:00', to: '22:00' },
}
// The time people most like to play in each part of the day; free starts nearest to it are offered first.
export const PART_SWEET_SPOT: Record<Part, string> = { morning: '09:30', afternoon: '14:00', evening: '18:30' }
export const GAME_MINUTES = 90
export const PLAYERS = 4
// The four players' levels may differ by at most this much (best to worst). A small pilot needs some room;
// tighten it once more players are looking.
export const LEVEL_GAP = 1.0
// How long the four have to say they're in (pay their share) once a game is found, and the latest that can run to.
export const HOLD_MINUTES = 120
export const HOLD_BEFORE_START_MINUTES = 60
// A game isn't offered for a start sooner than this, so everyone has time to answer and get there.
export const MIN_LEAD_MINUTES = 180
export const DEFAULT_LEVEL = 3

const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const slotKey = (s: Slot) => `${s.date}|${s.part}`

// Keep only well-formed, de-duplicated slots that haven't passed, soonest first (at most two weeks of them).
export function cleanSlots(raw: unknown, today: string): Slot[] {
  const seen = new Set<string>()
  const out: Slot[] = []
  for (const s of Array.isArray(raw) ? raw : []) {
    const date = typeof s?.date === 'string' ? s.date : ''
    const part = s?.part as Part
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !PARTS.includes(part) || date < today) continue
    const k = `${date}|${part}`
    if (seen.has(k)) continue
    seen.add(k); out.push({ date, part })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || PARTS.indexOf(a.part) - PARTS.indexOf(b.part)).slice(0, 42)
}

// The best set of `PLAYERS` from a pool for one time: levels within LEVEL_GAP, and among those the people who have
// waited longest. Null when no four fit.
export function bestFour(pool: Req[]): Req[] | null {
  if (pool.length < PLAYERS) return null
  const byLevel = [...pool].sort((a, b) => a.level - b.level || a.createdAt.localeCompare(b.createdAt))
  let best: Req[] | null = null
  let bestWait = ''
  for (let i = 0; i + PLAYERS <= byLevel.length; i++) {
    // Everyone whose level is within the gap of player i, then the longest-waiting four of them.
    const span = byLevel.slice(i).filter(r => r.level - byLevel[i].level <= LEVEL_GAP + 1e-9)
    if (span.length < PLAYERS) continue
    const four = [...span].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, PLAYERS)
    const wait = four.map(r => r.createdAt).sort().join(',')
    if (!best || wait < bestWait) { best = four; bestWait = wait }
  }
  return best
}

// Every game that could be made from the requests, soonest first, each person in at most one. `skip` names times
// that can't be used (no free court) so the next best is tried.
export function findGroups(reqs: Req[], skip: Set<string> = new Set()): Group[] {
  const keys = new Map<string, { venue: string; date: string; part: Part; kind: Kind }>()
  for (const r of reqs) for (const v of r.venues) for (const s of r.slots) {
    const k = `${v}|${s.date}|${s.part}|${r.kind}`
    if (!skip.has(k)) keys.set(k, { venue: v, date: s.date, part: s.part, kind: r.kind })
  }
  const ordered = Array.from(keys.entries()).sort(([, a], [, b]) => a.date.localeCompare(b.date) || PARTS.indexOf(a.part) - PARTS.indexOf(b.part) || a.venue.localeCompare(b.venue))
  const used = new Set<string>()
  const groups: Group[] = []
  for (const [, k] of ordered) {
    const pool = reqs.filter(r => !used.has(r.userId) && r.kind === k.kind && r.venues.includes(k.venue) && r.slots.some(s => s.date === k.date && s.part === k.part))
    const four = bestFour(pool)
    if (!four) continue
    four.forEach(r => used.add(r.userId))
    groups.push({ ...k, players: four })
  }
  return groups
}
export const groupKey = (g: { venue: string; date: string; part: Part; kind: Kind }) => `${g.venue}|${g.date}|${g.part}|${g.kind}`

// The best start time in a part of the day when a court is free for a whole game: the one nearest the part's sweet
// spot (9:30 am, 2 pm, 6:30 pm), inside the club's hours and not sooner than `earliest` (minutes after midnight, club
// time, on that date; pass 0 for a later day). Courts are tried in the order given at each time.
export function firstFreeStart(a: {
  part: Part; courts: string[]; busy: (court: string, start: string, end: string) => boolean
  open: string | null; close: string | null; earliest: number
}): { court: string; start: string; end: string } | null {
  if (!a.open || !a.close) return null
  const w = PART_WINDOW[a.part]
  const from = Math.max(toMin(w.from), toMin(a.open), Math.ceil(a.earliest / 30) * 30)
  const lastStart = Math.min(toMin(w.to), toMin(a.close)) - GAME_MINUTES
  const sweet = toMin(PART_SWEET_SPOT[a.part])
  const starts: number[] = []
  for (let m = from; m <= lastStart; m += 30) starts.push(m)
  starts.sort((x, y) => Math.abs(x - sweet) - Math.abs(y - sweet) || x - y)
  for (const m of starts) {
    const start = fromMin(m), end = fromMin(m + GAME_MINUTES)
    for (const c of a.courts) if (!a.busy(c, start, end)) return { court: c, start, end }
  }
  return null
}

// How many other people are looking at a time this person is also free (same game type, overlapping club and time,
// level within the gap): the encouraging number on the "We're on it" screen.
export function alsoLooking(me: Req, others: Req[]): number {
  const mine = new Set(me.slots.map(slotKey))
  return others.filter(o => o.userId !== me.userId && o.kind === me.kind && Math.abs(o.level - me.level) <= LEVEL_GAP + 1e-9
    && o.venues.some(v => me.venues.includes(v)) && o.slots.some(s => mine.has(slotKey(s)))).length
}

// When the held court is let go if not everyone has paid: two hours from now, but never later than an hour before.
export function holdUntil(nowMs: number, startMs: number): number {
  return Math.min(nowMs + HOLD_MINUTES * 60_000, startMs - HOLD_BEFORE_START_MINUTES * 60_000)
}

// "Sat morning", "Tonight", "Tomorrow afternoon" for a slot, given today's and tomorrow's dates (club time).
export function slotLabel(s: Slot, today: string, tomorrow: string): string {
  if (s.date === today) return s.part === 'evening' ? 'Tonight' : `This ${s.part}`
  if (s.date === tomorrow) return `Tomorrow ${s.part}`
  const day = new Date(`${s.date}T12:00:00Z`).toLocaleDateString('en-NZ', { weekday: 'short', timeZone: 'UTC' })
  return `${day} ${s.part}`
}
