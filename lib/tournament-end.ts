// Ending a tournament that isn't fully scored (pure, client-safe). The day after its date a live tournament shows
// "Needs results"; the organiser can enter the missing scores or end it with what's been played; a week after its date
// it ends by itself. How it ended is kept in tournaments.settings.ended (no database change).
export type Ended = { early: boolean; afterRound: number; scored: number; auto: boolean; at: string }
export const STALE_DAYS = 7

const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

// Live, but its day has gone (the club's date).
export const needsResults = (t: { status: string; date: string }, today: string): boolean => t.status === 'in_progress' && String(t.date) < today
// Live and a week past its day: the job ends it.
export const isStale = (t: { status: string; date: string }, today: string): boolean => t.status === 'in_progress' && addDays(String(t.date), STALE_DAYS) <= today

export const endedOf = (t: { settings?: unknown }): Ended | null => {
  const e = (t.settings as any)?.ended
  return e && typeof e === 'object' ? (e as Ended) : null
}
// What ending now would do, for the confirm screen.
export function endSummary(matches: { status: string; round_number: number }[]): { scored: number; unplayed: number; afterRound: number } {
  const scored = matches.filter(m => m.status === 'completed')
  return { scored: scored.length, unplayed: matches.length - scored.length, afterRound: scored.reduce((r, m) => Math.max(r, m.round_number), 0) }
}
export const endedLine = (e: Ended): string =>
  e.scored === 0 ? 'Ended with no results' : e.early ? `Ended early after round ${e.afterRound}` : 'Finished'
