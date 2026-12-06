// Lessons: the rules, with no database (client-safe). A lesson is a booking with a coach on it: the court is held like
// any booking, the price is the coach's price for that length.
import { dayHours, parseWeek, toMinutes, fromMinutes, type WeekHours, type DayHours } from '@/lib/venue-hours'

export const LESSON_LENGTHS = [30, 60, 90] as const
export type LessonLength = typeof LESSON_LENGTHS[number]
export const LESSON_DAYS_AHEAD = 28

export type Coach = {
  id: string; venue_slug: string; name: string; focus: string | null
  price_30: number | null; price_60: number | null; price_90: number | null
  hours: WeekHours | null; active: boolean
}

export const coachFrom = (r: any): Coach => ({
  id: r.id, venue_slug: r.venue_slug, name: r.name, focus: r.focus ?? null,
  price_30: r.price_30 == null ? null : Number(r.price_30), price_60: r.price_60 == null ? null : Number(r.price_60), price_90: r.price_90 == null ? null : Number(r.price_90),
  hours: parseWeek(r.hours), active: r.active !== false,
})

export function lessonPrice(c: Pick<Coach, 'price_30' | 'price_60' | 'price_90'>, minutes: number): number | null {
  const p = minutes === 30 ? c.price_30 : minutes === 60 ? c.price_60 : minutes === 90 ? c.price_90 : null
  return p != null && p > 0 ? p : null
}
export const lengthsOf = (c: Coach): LessonLength[] => LESSON_LENGTHS.filter(m => lessonPrice(c, m) !== null)
// "from $90": the coach's lowest price.
export const fromPrice = (c: Coach): number | null => {
  const ps = LESSON_LENGTHS.map(m => lessonPrice(c, m)).filter((p): p is number => p !== null)
  return ps.length ? Math.min(...ps) : null
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join('') || '?'

export type Span = [number, number] // minutes since midnight, [start, end)
const overlaps = (a: Span, b: Span) => a[0] < b[1] && b[0] < a[1]

// Start times for a lesson on a day: inside the coach's hours AND the club's, not started yet, the coach free, and at
// least one court free for the whole lesson. Each comes with the first free court (courts in the club's own order).
export function freeLessonTimes(input: {
  coachHours: WeekHours | null; clubDay: DayHours; date: string; minutes: number
  courts: string[]; courtBusy: Record<string, Span[]>; coachBusy: Span[]; nowMinOnDate: number | null
}): { time: string; courtId: string }[] {
  const coachDay = input.coachHours ? dayHours(input.coachHours, input.date) : null
  if (!coachDay || !input.clubDay) return []
  const from = Math.max(toMinutes(coachDay.open), toMinutes(input.clubDay.open))
  const to = Math.min(toMinutes(coachDay.close), toMinutes(input.clubDay.close))
  const out: { time: string; courtId: string }[] = []
  for (let s = Math.ceil(from / 30) * 30; s + input.minutes <= to; s += 30) {
    if (input.nowMinOnDate !== null && s <= input.nowMinOnDate) continue
    const span: Span = [s, s + input.minutes]
    if (input.coachBusy.some(b => overlaps(b, span))) continue
    const court = input.courts.find(c => !(input.courtBusy[c] ?? []).some(b => overlaps(b, span)))
    if (court) out.push({ time: fromMinutes(s), courtId: court })
  }
  return out
}

export const spanOf = (start: string, end: string): Span => [toMinutes(start.slice(0, 5)), toMinutes(end.slice(0, 5)) || 24 * 60]
