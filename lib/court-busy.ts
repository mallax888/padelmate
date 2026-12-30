// Which courts are taken, without saying who booked or what they paid. Players and signed-out visitors read the
// court_busy view (court, date, times and status only), because the bookings table itself is private to the person
// who booked, the people playing in that game and the club team. Until that view is on a database the read falls
// back to the bookings table, so the app works the same either side of the database update.
// strict: a read that fails (no signal) throws instead of coming back empty, so "couldn't check" is never shown as
// "every court free".
export async function readBusy<T = any>(sb: any, build: (table: any) => PromiseLike<{ data: T[] | null; error: any }>, o: { strict?: boolean } = {}): Promise<T[]> {
  const viaView = await build(sb.from('court_busy'))
  if (!viaView.error) return viaView.data ?? []
  const viaTable = await build(sb.from('bookings'))
  if (viaTable.error && o.strict) throw new Error(`Could not read taken courts: ${viaTable.error.message ?? viaTable.error}`)
  return viaTable.data ?? []
}

// Every taken slot at some courts over some days, read in pages: the database hands back at most 1,000 rows per
// request, and two weeks at a busy club can be more than that (a cut-off list would show taken times as free).
export type BusyRow = { court_id: string; date: string; start_time: string; duration_minutes: number }
const PAGE = 1000
export async function readBusyDays(sb: any, courtIds: string[], dates: string[]): Promise<BusyRow[]> {
  if (!courtIds.length || !dates.length) return []
  const out: BusyRow[] = []
  for (let from = 0; from < 50 * PAGE; from += PAGE) {
    const page = await readBusy<BusyRow>(sb, (q: any) => q
      .select('court_id, date, start_time, duration_minutes')
      .in('court_id', courtIds).in('date', dates).in('status', ['confirmed', 'blocked'])
      .order('date').order('start_time').order('court_id')
      .range(from, from + PAGE - 1), { strict: true })
    out.push(...page.map(r => ({ court_id: r.court_id, date: r.date, start_time: String(r.start_time).slice(0, 5), duration_minutes: r.duration_minutes ?? 60 })))
    if (page.length < PAGE) break
  }
  return out
}

// The days Book a court shows, with their taken slots: sent with the page so the Quiet/Busy labels show at once and
// a tapped day's times need no wait (they're checked again quietly after).
export type BusyDays = { venue: string; dates: string[]; rows: BusyRow[] }
export const coversDays = (b: BusyDays | null | undefined, venue: string, dates: string[]): b is BusyDays =>
  !!b && b.venue === venue && dates.every(d => b.dates.includes(d))

// Taken half-hours (minutes from midnight) per court, for one day's rows.
export function busyByCourtFrom(rows: Pick<BusyRow, 'court_id' | 'start_time' | 'duration_minutes'>[], courtIds: string[]): Record<string, Set<number>> {
  const busy: Record<string, Set<number>> = {}
  for (const id of courtIds) busy[id] = new Set<number>()
  for (const b of rows) {
    const start = parseInt(b.start_time.slice(0, 2)) * 60 + parseInt(b.start_time.slice(3, 5))
    for (let m = 0; m < (b.duration_minutes ?? 60); m += 30) busy[b.court_id]?.add(start + m)
  }
  return busy
}

// How full each day is (0 to 1) across a club's courts, for the Quiet/Moderate/Busy labels.
export function dayBusynessFrom(rows: Pick<BusyRow, 'date' | 'duration_minutes'>[], dates: string[], courtCount: number): Record<string, number> {
  if (!courtCount) return {}
  const OPEN_MINUTES_PER_DAY = (22 - 7) * 60
  const booked: Record<string, number> = {}
  for (const b of rows) booked[b.date] = (booked[b.date] ?? 0) + (b.duration_minutes ?? 60)
  const out: Record<string, number> = {}
  for (const d of dates) out[d] = Math.min((booked[d] ?? 0) / (courtCount * OPEN_MINUTES_PER_DAY), 1)
  return out
}

// One day hour by hour: how many of the club's courts are taken in each hour it's open (0 to 1), and the first few times
// a court could still be started for an hour, evenings first (that's what people look for). `nowMin` is the club's own
// time when the day is today, so what has already gone by isn't offered.
export type DayShape = { hours: { at: number; full: number }[]; free: number[]; evening: boolean }
const EVENING = 17 * 60
export function dayShape(rows: BusyRow[], date: string, courtIds: string[], open: number, close: number, nowMin: number | null = null): DayShape {
  const busy = busyByCourtFrom(rows.filter(r => r.date === date), courtIds), taken = (id: string, m: number) => busy[id].has(m)
  const hours: DayShape['hours'] = []
  for (let h = open; h + 60 <= close; h += 60) hours.push({ at: h, full: courtIds.length ? courtIds.reduce((n, id) => n + (taken(id, h) ? 0.5 : 0) + (taken(id, h + 30) ? 0.5 : 0), 0) / courtIds.length : 0 })
  const starts: number[] = []
  for (let m = open; m + 60 <= close; m += 30) if ((nowMin === null || m > nowMin) && courtIds.some(id => !taken(id, m) && !taken(id, m + 30))) starts.push(m)
  const late = starts.filter(m => m >= EVENING), from = late.length ? late : starts
  // Not three half-hours in a row: spread out, so they're real choices.
  const free: number[] = []
  for (const m of from) if (free.length < 3 && (free.length === 0 || m - free[free.length - 1] >= 60)) free.push(m)
  return { hours, free, evening: late.length > 0 }
}
// How many of a date's three pieces are lit: none with nothing booked, then quiet, filling up, nearly full.
export const fullLevel = (ratio: number): 0 | 1 | 2 | 3 => (ratio <= 0 ? 0 : ratio < 0.3 ? 1 : ratio < 0.7 ? 2 : 3)
// The words that go with them.
export const fullWord = (ratio: number): string => ['quiet', 'quiet', 'filling up', 'nearly full'][fullLevel(ratio)]
