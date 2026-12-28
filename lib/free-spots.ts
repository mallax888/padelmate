// Where a booking could move to on a day: every start time with the courts that are free for the whole game. Pure, for the
// Board's "Move this game" list.
import { dayHours, toMinutes, type WeekHours } from '@/lib/venue-hours'
type Row = { id: string; court_id: string; date: string; start_time: string; end_time: string; status: string }
export type SpotRow = { start: number; free: string[] }

export function freeSpots(i: { courtIds: string[]; bookings: Row[]; week: WeekHours | null | undefined; date: string; minutes: number; moving: Row; today: string; nowMin: number }): SpotRow[] {
  const h = dayHours(i.week, i.date)
  if (!h || i.date < i.today) return []
  const open = toMinutes(h.open), last = toMinutes(h.close) - i.minutes, old = toMinutes(i.moving.start_time), sameDay = i.date === i.moving.date
  const starts = new Set<number>(); for (let t = open; t <= last; t += 30) starts.add(t)
  if (old >= open && old <= last) starts.add(old) // a game that starts at quarter past can keep its own time
  const busy = i.bookings.filter(b => b.date === i.date && b.status !== 'cancelled' && b.id !== i.moving.id).map(b => { const from = toMinutes(b.start_time), to = toMinutes(b.end_time); return { court: b.court_id, from, to: to > from ? to : 1440 } })
  return Array.from(starts).sort((a, b) => a - b)
    // Today: from now on, or its own time, so a game that has just begun can still change court.
    .filter(t => i.date > i.today || t >= i.nowMin || (sameDay && t === old))
    .map(start => ({ start, free: i.courtIds.filter(c => !(sameDay && start === old && c === i.moving.court_id) && !busy.some(b => b.court === c && b.from < start + i.minutes && b.to > start)) }))
}

export function shiftLabel(start: number, old: number): string {
  const d = Math.abs(start - old); if (d === 0) return 'Same time'
  const h = Math.floor(d / 60), m = d % 60, t = h === 0 ? `${m} min` : m === 0 ? `${h} ${h === 1 ? 'hour' : 'hours'}` : m === 30 ? `${h}.5 hours` : `${h} h ${m} min`
  return `${t} ${start > old ? 'later' : 'earlier'}`
}
