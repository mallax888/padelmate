// A club's week drawn as bars, and the three ways of setting it (every day the same, the weekend different, or each
// day on its own). Pure: the Courts page and its hours pop-up both read from here.
import { DAY_KEYS, DAY_NAMES, toMinutes, weekBounds, type DayHours, type DayKey, type WeekHours } from '@/lib/venue-hours'
import { isPeakTime } from '@/lib/pricing'

export const WEEKDAYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri'], WEEKEND: DayKey[] = ['sat', 'sun']
const same = (a: DayHours, b: DayHours) => a === b || (!!a && !!b && a.open === b.open && a.close === b.close)
export type HoursMode = 'every' | 'weekend' | 'each'
export function hoursMode(w: WeekHours): HoursMode {
  if (DAY_KEYS.every(d => same(w[d], w.mon))) return 'every'
  return WEEKDAYS.every(d => same(w[d], w.mon)) && same(w.sat, w.sun) ? 'weekend' : 'each'
}
export const setDays = (w: WeekHours, days: readonly DayKey[], h: DayHours): WeekHours => ({ ...w, ...Object.fromEntries(days.map(d => [d, h ? { ...h } : null])) })
/** Changing how it's set: the days that now go together take the first of them that is open. */
export function intoMode(w: WeekHours, mode: HoursMode): WeekHours {
  const lead = (days: readonly DayKey[]) => w[days.find(d => w[d]) ?? days[0]]
  if (mode === 'every') return setDays(w, DAY_KEYS, lead(DAY_KEYS))
  return mode === 'weekend' ? setDays(setDays(w, WEEKDAYS, lead(WEEKDAYS)), WEEKEND, lead(WEEKEND)) : w
}

export type Stretch = { from: number; to: number; kind: 'open' | 'peak' | 'closed' }
export type HoursRow = { label: string; hours: DayHours; parts: Stretch[] }
const A_MONDAY = '2026-01-05', A_SATURDAY = '2026-01-10'
/** One bar for each run of days with the same hours. Weekdays and the weekend are always apart: peak differs. */
export function hoursPicture(w: WeekHours, peakPrice: boolean): { from: number; to: number; rows: HoursRow[] } {
  const { firstHour, lastHour } = weekBounds(w), from = firstHour * 60, to = Math.min(24, lastHour) * 60
  const runs = (days: DayKey[], date: string) => {
    const out: HoursRow[] = []
    for (let i = 0; i < days.length;) {
      let j = i; while (j + 1 < days.length && same(w[days[j + 1]], w[days[i]])) j++
      const h = w[days[i]], parts: Stretch[] = []
      for (let m = from; m < to; m += 30) {
        const open = !!h && m >= toMinutes(h.open) && m < toMinutes(h.close)
        const kind = !open ? 'closed' : peakPrice && isPeakTime(date, `${String(Math.floor(m / 60)).padStart(2, '0')}:00`) ? 'peak' : 'open', last = parts[parts.length - 1]
        if (last?.kind === kind) last.to = m + 30; else parts.push({ from: m, to: m + 30, kind })
      }
      out.push({ label: i === j ? DAY_NAMES[days[i]] : `${DAY_NAMES[days[i]]}–${DAY_NAMES[days[j]]}`, hours: h, parts }); i = j + 1
    }
    return out
  }
  return { from, to, rows: [...runs(WEEKDAYS, A_MONDAY), ...runs(WEEKEND, A_SATURDAY)] }
}
