// Live scoring for Americano and Mexicano (pure, client-safe): taps, spoken scores, the leaderboard with who moved,
// and the words the announcer reads out.

export type Score = { a: number; b: number }
export type Scoring = 'tap' | 'voice' | 'both'
export const SCORINGS: Scoring[] = ['tap', 'voice', 'both']

// A rotation match is played to a set number of points in total (e.g. 24): 15–9 is a finished 24-point match.
export const isComplete = (s: Score, target: number): boolean => s.a + s.b >= target
export function addPoint(s: Score, team: 1 | 2, target: number): Score {
  if (isComplete(s, target)) return s
  return team === 1 ? { a: s.a + 1, b: s.b } : { a: s.a, b: s.b + 1 }
}
export const validScore = (s: Score, target: number): boolean =>
  Number.isInteger(s.a) && Number.isInteger(s.b) && s.a >= 0 && s.b >= 0 && s.a + s.b <= target

// ------------------------------------------------------------------ numbers in words

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
export function numberWord(n: number): string {
  if (n < 20) return ONES[n]
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '')
  return String(n)
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
// "Fourteen, nine" / "Twelve all".
export const spokenScore = (s: Score): string => (s.a === s.b ? `${cap(numberWord(s.a))} all` : `${cap(numberWord(s.a))}, ${numberWord(s.b)}`)

// "twenty one" / "twenty-one" / "love" → digits, so the rest of the parser only deals with numbers.
const WORD_NUM: Record<string, number> = { love: 0, nil: 0, oh: 0, zero: 0, won: 1, to: -1, too: 2, for: -1, ate: 8 }
function wordsToDigits(text: string): string {
  const toks = text.split(/\s+/).filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]
    const ten = TENS.indexOf(t)
    if (ten >= 2) {
      const next = ONES.indexOf(toks[i + 1] ?? '')
      if (next >= 1 && next <= 9) { out.push(String(ten * 10 + next)); i++; continue }
      out.push(String(ten * 10)); continue
    }
    const one = ONES.indexOf(t)
    if (one >= 0) { out.push(String(one)); continue }
    if (t in WORD_NUM && WORD_NUM[t] >= 0 && ['love', 'nil', 'zero'].includes(t)) { out.push(String(WORD_NUM[t])); continue }
    out.push(t)
  }
  return out.join(' ')
}

// ------------------------------------------------------------------ what the scorer said

export type Spoken = { kind: 'set'; score: Score } | { kind: 'point'; team: 1 | 2 } | { kind: 'undo' }
export type TeamNames = { one: string[]; two: string[] }

const TEAM_WORDS: Record<1 | 2, string[]> = { 1: ['team one', 'team 1', 'blue', 'top'], 2: ['team two', 'team 2', 'lime', 'green', 'yellow', 'bottom'] }

// "15 9", "fifteen nine", "fourteen all", "point Cara", "Cara", "point team two", "undo".
// The first number is always the top team (the order on the screen and in the read-back).
export function parseSpoken(raw: string, names: TeamNames): Spoken | null {
  const text = wordsToDigits(raw.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim())
  if (!text) return null
  if (/\b(undo|take (that|it) back|cancel( that)?|go back|oops|scratch that)\b/.test(text)) return { kind: 'undo' }
  const all = text.match(/\b(\d{1,2}) (all|each|apiece|a piece)\b/)
  if (all) { const n = Number(all[1]); return { kind: 'set', score: { a: n, b: n } } }
  const nums = (text.match(/\b\d{1,2}\b/g) ?? []).map(Number)
  if (nums.length >= 2 && !/\bteam (1|2)\b/.test(text)) return { kind: 'set', score: { a: nums[0], b: nums[1] } }
  // A point: by a player's first name, or a team word. Whichever comes first in what was said.
  const at = (word: string) => { const m = new RegExp(`\\b${word.replace(/[^a-z0-9 ]/g, '')}\\b`).exec(text); return m ? m.index : -1 }
  let best: { team: 1 | 2; pos: number } | null = null
  for (const team of [1, 2] as const) {
    const words = [...(team === 1 ? names.one : names.two).map(n => n.toLowerCase().split(/\s+/)[0]).filter(w => w.length >= 2), ...TEAM_WORDS[team]]
    for (const w of words) { const p = at(w); if (p >= 0 && (!best || p < best.pos)) best = { team, pos: p } }
  }
  return best ? { kind: 'point', team: best.team } : null
}

// ------------------------------------------------------------------ leaderboard with who moved

export type LMatch = { round: number; done: boolean; a: number | null; b: number | null; t1: [string, string]; t2: [string, string] }
export type LRow = { id: string; name: string; points: number; played: number; won: number; rank: number; move: number }

function tally(ids: { id: string; name: string }[], ms: LMatch[]) {
  const t = new Map(ids.map(p => [p.id, { ...p, points: 0, played: 0, won: 0 }]))
  for (const m of ms) {
    if (!m.done) continue
    const a = m.a ?? 0, b = m.b ?? 0
    for (const [id, pts, w] of [[m.t1[0], a, a > b], [m.t1[1], a, a > b], [m.t2[0], b, b > a], [m.t2[1], b, b > a]] as [string, number, boolean][]) {
      const x = t.get(id); if (!x) continue
      x.points += pts; x.played++; if (w) x.won++
    }
  }
  const rows = Array.from(t.values()).sort((x, y) => y.points - x.points || y.won - x.won || x.name.localeCompare(y.name))
  const rank = new Map<string, number>()
  rows.forEach((r, i) => rank.set(r.id, i > 0 && r.points === rows[i - 1].points && r.won === rows[i - 1].won ? rank.get(rows[i - 1].id)! : i + 1))
  return { rows, rank }
}

// Standings now, and how many places each player moved since the round before the last finished one.
export function standings(players: { id: string; name: string }[], matches: LMatch[]): LRow[] {
  const rounds = Array.from(new Set(matches.map(m => m.round))).sort((a, b) => a - b)
  const finished = rounds.filter(r => matches.filter(m => m.round === r).every(m => m.done))
  const last = finished[finished.length - 1]
  const now = tally(players, matches)
  const before = last && last > 1 ? tally(players, matches.filter(m => m.round < last)) : null
  return now.rows.map(r => ({ ...r, rank: now.rank.get(r.id)!, move: before ? before.rank.get(r.id)! - now.rank.get(r.id)! : 0 }))
}

// ------------------------------------------------------------------ the announcer

const and = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)
export function roundDoneText(round: number, rows: LRow[], last: boolean): string {
  const [one, two] = rows
  if (!one) return `Round ${round} is done.`
  if (last) return `That's the last round. ${one.name} wins with ${one.points} points${two ? `, ${two.name} second on ${two.points}` : ''}. Well played, everyone!`
  return `Round ${round} is done. ${one.name} leads with ${one.points} points${two ? `, ${two.name} second on ${two.points}` : ''}.`
}
export function nextRoundText(round: number, courts: { court: string; t1: [string, string]; t2: [string, string] }[], sitting: string[]): string {
  const lines = courts.map(c => `${c.court}: ${and(c.t1)} against ${and(c.t2)}.`)
  return `Round ${round} is ready. ${lines.join(' ')}${sitting.length ? ` Sitting out: ${and(sitting)}.` : ''}`
}
export function matchDoneText(court: string, t1: [string, string], t2: [string, string], s: Score): string {
  if (s.a === s.b) return `${court} is a draw, ${spokenScore(s).toLowerCase()}.`
  const [w, x, y] = s.a > s.b ? [t1, s.a, s.b] : [t2, s.b, s.a]
  return `${court}: ${and(w)} win, ${numberWord(x)} ${numberWord(y)}.`
}

// ------------------------------------------------------------------ show on a screen

// The short code a TV types at /tv to open a tournament's live screen: the first six characters of its id.
export const screenCode = (id: string): string => id.replace(/-/g, '').slice(0, 6).toUpperCase()
export const cleanCode = (raw: string): string => raw.replace(/[^0-9a-f]/gi, '').slice(0, 6).toUpperCase()
