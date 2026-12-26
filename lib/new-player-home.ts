// Home with no game booked (design B): the home club with one live fact (free court slots left today), Find a game
// with how many open games fit your level, Tournaments with the next one taking entries, and, for someone who has
// never played, "How PadelTech works". Pure functions; the page passes the facts in.
import { toMinutes, type DayHours } from '@/lib/venue-hours'

export type Busy = { court_id: string; start_time: string; duration_minutes: number }

// Whole-hour slots still to come today, court by court, that nobody has booked (or blocked). An hour that has started
// can't be booked any more, so it doesn't count.
export function freeSlotsLeft(courtIds: string[], busy: Busy[], day: DayHours, nowMinutes: number): number {
  if (!day || !courtIds.length) return 0
  const open = toMinutes(day.open), close = toMinutes(day.close)
  let n = 0
  for (const id of courtIds) {
    const taken = busy.filter(b => b.court_id === id).map(b => { const s = toMinutes(String(b.start_time).slice(0, 5)); return [s, s + (b.duration_minutes || 60)] as const })
    for (let s = Math.ceil(Math.max(open, nowMinutes) / 60) * 60; s + 60 <= close; s += 60) {
      if (!taken.some(([a, z]) => s < z && s + 60 > a)) n++
    }
  }
  return n
}

export const freeLine = (courts: number, free: number, closedToday: boolean): string =>
  closedToday ? `${courts} ${courts === 1 ? 'court' : 'courts'} · closed today, book for another day`
  : free === 0 ? `${courts} ${courts === 1 ? 'court' : 'courts'} · full for the rest of today`
  : `${courts} ${courts === 1 ? 'court' : 'courts'} · ${free} free ${free === 1 ? 'slot' : 'slots'} left today`

// Open games that fit a player's level (no level yet: every game fits), with spots left, not theirs.
export type GameFit = { skill_min: number; skill_max: number; spotsLeft: number; mine: boolean }
export const fitsCount = (games: GameFit[], rating: number | null): number =>
  games.filter(g => g.spotsLeft > 0 && !g.mine && (rating === null || (rating >= g.skill_min - 0.25 && rating <= g.skill_max + 0.25))).length

export const gamesLine = (n: number): string => n === 0 ? 'Start one and we\u2019ll find players' : `${n} open ${n === 1 ? 'game fits' : 'games fit'} your level`
export const tournamentLine = (t: { name: string; spotsLeft: number | null } | null): string =>
  !t ? 'Americanos, round robins and more' : t.spotsLeft === null ? `${t.name} · taking entries` : t.spotsLeft <= 0 ? `${t.name} · waiting list` : `${t.name} · ${t.spotsLeft} ${t.spotsLeft === 1 ? 'spot' : 'spots'} left`
