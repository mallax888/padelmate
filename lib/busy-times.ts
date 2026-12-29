// The rules behind Busy times: how full the courts were hour by hour, how that compares with the days just before, the
// members, and which empty times to fill first. Pure. How full comes from the Numbers page's own sum (occupancyIn), by
// the minutes really played in each hour, so a game from 7:00 to 8:30 fills half of 8 am too and the two pages agree.
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { occupancyIn, playersIn, type NBooking, type NCourt, type NSplit } from '@/lib/numbers'
import type { SlotDemand } from '@/lib/money-demand'
import type { DateRange } from '@/lib/report-rules'
import type { WeekHours } from '@/lib/venue-hours'

export type BusyMember = { id: string; full_name: string | null; created_at: string; membership_tier: string }
export type Compared = { value: number; previous: number }
export type Drifting = { id: string; name: string; tier: string; daysSince: number | null }
export type BusyTimes = {
  full: Compared; bookings: Compared; players: Compared; newMembers: Compared
  activeMembers: number // on a paid plan right now
  retention: number | null // members of 60+ days who booked in the last 30
  drifting: Drifting[] // nothing booked in 30 days
  trend: { label: string; bookings: number }[] // days for a week, otherwise weeks
  hours: number[]; heat: (number | null)[][] // Monday first; null: closed
}

const EARNED = (s: string) => s === 'confirmed' || s === 'completed'
const ymd = (d: Date) => format(d, 'yyyy-MM-dd')

export function busyTimes(i: { bookings: NBooking[]; splits: NSplit[]; members: BusyMember[]; courts: NCourt[]; week: WeekHours | null; today: string; range: DateRange; before: DateRange }): BusyTimes {
  const { range, before, today } = i, span = (r: DateRange) => ({ ...r, label: '' })
  const good = i.bookings.filter(b => EARNED(b.status)), within = (d: string, r: DateRange) => d >= r.from && d <= r.to
  const now = occupancyIn(i, span(range)), was = occupancyIn(i, span(before))
  const sharers = new Map<string, string[]>()
  for (const s of i.splits) if (s.user_id) sharers.set(s.booking_id, [...(sharers.get(s.booking_id) ?? []), s.user_id])
  const both = (n: (r: DateRange) => number): Compared => ({ value: n(range), previous: n(before) })

  const trend: BusyTimes['trend'] = [], end = parseISO(range.to), count = (from: string, to: string) => good.filter(b => b.date >= from && b.date <= to).length
  if (range.days <= 7) for (let d = range.days - 1; d >= 0; d--) { const day = ymd(addDays(end, -d)); trend.push({ label: format(parseISO(day), 'EEE'), bookings: count(day, day) }) }
  else for (let w = Math.ceil(range.days / 7) - 1; w >= 0; w--) {
    const to = ymd(addDays(end, -w * 7)), from = ymd(addDays(end, -w * 7 - 6))
    trend.push({ label: w === 0 && range.to === today ? 'This week' : format(parseISO(to), 'd MMM'), bookings: count(from, to) })
  }

  const last = new Map<string, string>()
  for (const b of good) if (b.user_id && b.date > (last.get(b.user_id) ?? '')) last.set(b.user_id, b.date)
  const day0 = parseISO(today), ago = (id: string) => { const l = last.get(id); return l ? differenceInCalendarDays(day0, parseISO(l)) : null }
  const age = (m: BusyMember) => differenceInCalendarDays(day0, parseISO(m.created_at.slice(0, 10)))
  const old = i.members.filter(m => age(m) >= 60)
  return {
    full: { value: now.pct ?? 0, previous: was.pct ?? 0 },
    bookings: both(r => good.filter(b => within(b.date, r)).length),
    players: both(r => playersIn(i, span(r), sharers).size),
    newMembers: both(r => i.members.filter(m => within(m.created_at.slice(0, 10), r)).length),
    activeMembers: i.members.filter(m => m.membership_tier !== 'casual').length,
    retention: old.length ? Math.round(old.filter(m => { const a = ago(m.id); return a !== null && a < 30 }).length / old.length * 100) : null,
    drifting: i.members.filter(m => age(m) >= 30).map(m => ({ id: m.id, name: m.full_name ?? 'Member', tier: m.membership_tier, daysSince: ago(m.id) }))
      .filter(m => m.daysSince === null || m.daysSince >= 30).sort((a, b) => (b.daysSince ?? 9999) - (a.daysSince ?? 9999)),
    trend, hours: now.hours, heat: now.heat,
  }
}

/** "▲ 9", "▼ 6 points": plain amounts, never a percentage, so a small start can't make a silly number. */
export function versus(c: Compared, points = false): string {
  const d = c.value - c.previous
  if (d === 0) return 'No change'
  return `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}${points ? (Math.abs(d) === 1 ? ' point' : ' points') : ''}`
}

export type HourCell = { day: number; hour: number; pct: number }
/** The fullest hour of the week (the earlier one when two tie), or null when nothing was played. */
export function busiestHour(b: Pick<BusyTimes, 'hours' | 'heat'>): HourCell | null {
  let best: HourCell | null = null
  b.heat.forEach((row, day) => row.forEach((pct, k) => { if (pct && (!best || pct > best.pct)) best = { day, hour: b.hours[k], pct } }))
  return best
}

const mondayFirst = (date: string) => (parseISO(date).getDay() + 6) % 7
export type ToFill = SlotDemand & { /** How full this hour of the week usually is. */ usual: number; soon: boolean }
/** The empty times most worth an offer: what the free courts could earn, less the part that usually sells by itself. A time
 *  that starts too soon to offer comes last. */
export function timesToFill(slots: SlotDemand[], b: Pick<BusyTimes, 'hours' | 'heat'>, tooSoon: (s: SlotDemand) => boolean, limit: number): ToFill[] {
  return slots.map(s => ({ ...s, usual: b.heat[mondayFirst(s.date)]?.[b.hours.indexOf(Number(s.from.slice(0, 2)))] ?? 0, soon: tooSoon(s) }))
    .sort((x, y) => Number(x.soon) - Number(y.soon) || y.potential * (100 - y.usual) - x.potential * (100 - x.usual) || (x.date + x.from < y.date + y.from ? -1 : 1))
    .slice(0, limit)
}
export const inDateOrder = <T extends { date: string; from: string }>(xs: T[]) => [...xs].sort((a, b) => (a.date + a.from < b.date + b.from ? -1 : 1))
export const cellOf = (s: { date: string; from: string }) => `${mondayFirst(s.date)}-${Number(s.from.slice(0, 2))}`
