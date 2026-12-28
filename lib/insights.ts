// The numbers behind the monthly owner report and the pricing suggestions, and the price-test rules the booking
// screen and the server's price check share. Pure functions (no database, the clock passed in) so they are tested
// on their own. Owners only: none of this is shown to front desk or players.
//
// Everything is counted in half-hour pieces of court time within the club's opening hours: a piece is booked when
// a booking (not cancelled, not a block) covers it, and a blocked piece is not for sale at all. A booking's price is
// spread evenly over its pieces, so the takings of a time window are fair however bookings straddle it.
import { isPeakTime } from '@/lib/pricing'
import { dayHours, toMinutes, type WeekHours } from '@/lib/venue-hours'
import { dowOf, testCovers, type PriceTest } from '@/lib/price-tests'
export { applyTestChange, dowOf, testChangePerHour, testCovers, type PriceTest } from '@/lib/price-tests'

export type InCourt = { id: string; name: string; type?: string | null; price_per_hour: number; price_per_hour_peak: number | null }
export type InBooking = {
  id?: string; court_id: string; date: string; start_time: string; end_time: string; status: string
  price_nzd: number | string | null; user_id: string | null; created_at?: string | null; offer_id?: string | null
}
export type InWait = { user_id: string; date: string; start_time: string; duration_minutes: number; status: string; notified_at: string | null }
export type InSplit = { booking_id: string; user_id: string | null; amount_nzd: number | string; status: string; reminder_count?: number | null }

export const TEST_DAYS = 28
export const SUGGESTION_WEEKS = 8
export const SNOOZE_DAYS = 30
// Price ideas need real history: at least four weeks of it, and this many paid games in the last eight weeks.
// With less, any estimate would be made up, so Suggestions says it needs more bookings instead.
export const MIN_HISTORY_DAYS = 28
export const MIN_BOOKINGS = 40
const UNIT = 30
const EARNED = (s: string) => s === 'confirmed' || s === 'completed'
const OCCUPIES = (s: string) => s !== 'cancelled' && s !== 'blocked'

const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
const pad = (n: number) => String(n).padStart(2, '0')
const hm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
export function addDays(d: string, n: number): string {
  const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10)
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000)
const num = (v: unknown) => Number(v) || 0

// "11 am", "12:30 pm"
export function clock12(m: number): string {
  const h = Math.floor(m / 60) % 24, mm = m % 60
  return `${h % 12 === 0 ? 12 : h % 12}${mm ? `:${pad(mm)}` : ''} ${h < 12 ? 'am' : 'pm'}`
}
const DAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function daysLabel(days: number[] | null): string {
  if (!days || days.length === 0 || days.length === 7) return 'Every day'
  const s = [...days].sort().join(',')
  if (s === '1,2,3,4,5') return 'Weekdays'
  if (s === '0,6') return 'Weekends'
  return days.length === 1 ? DAY_PLURAL[days[0]] : days.map(d => DAY_SHORT[d]).join(', ')
}

// ---------------------------------------------------------------- court time

type Piece = { court: InCourt; date: string; dow: number; min: number; booked: boolean; money: number }

// Every sellable half hour from `from` to `to` (inclusive), with whether it was booked and the takings on it.
function pieces(courts: InCourt[], bookings: InBooking[], week: WeekHours | null | undefined, from: string, to: string): Piece[] {
  const occ = new Map<string, number>() // key -> money on it (booked)
  const blocked = new Set<string>()
  for (const b of bookings) {
    if (b.date < from || b.date > to || b.status === 'cancelled') continue
    const s = toMin(b.start_time), e = toMin(b.end_time) > s ? toMin(b.end_time) : s + 60
    const n = Math.max(1, Math.ceil((e - s) / UNIT))
    const each = EARNED(b.status) ? num(b.price_nzd) / n : 0
    for (let m = Math.floor(s / UNIT) * UNIT; m < e; m += UNIT) {
      const k = `${b.court_id}|${b.date}|${m}`
      if (b.status === 'blocked') blocked.add(k)
      else if (OCCUPIES(b.status)) occ.set(k, (occ.get(k) ?? 0) + each)
    }
  }
  const out: Piece[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const hours = dayHours(week, d)
    if (!hours) continue
    const dow = dowOf(d)
    for (let m = toMinutes(hours.open); m + UNIT <= toMinutes(hours.close); m += UNIT) {
      for (const c of courts) {
        const k = `${c.id}|${d}|${m}`
        if (blocked.has(k)) continue
        out.push({ court: c, date: d, dow, min: m, booked: occ.has(k), money: occ.get(k) ?? 0 })
      }
    }
  }
  return out
}

type Tally = { sellable: number; booked: number; money: number }
const tally = (ps: Piece[]): Tally => ps.reduce((t, p) => ({ sellable: t.sellable + 1, booked: t.booked + (p.booked ? 1 : 0), money: t.money + p.money }), { sellable: 0, booked: 0, money: 0 })
const fill = (t: Tally) => (t.sellable ? t.booked / t.sellable : 0)
const pct = (x: number) => Math.round(x * 100)

// People who played: bookers and the players who took a share.
function playersOf(bookings: InBooking[], splits: InSplit[], from: string, to: string): Set<string> {
  const ids = new Set<string>(), inRange = new Set<string>()
  for (const b of bookings) {
    if (b.date < from || b.date > to || !OCCUPIES(b.status)) continue
    if (b.user_id) ids.add(b.user_id)
    if (b.id) inRange.add(b.id)
  }
  for (const s of splits) if (s.user_id && inRange.has(s.booking_id) && s.status !== 'cancelled') ids.add(s.user_id)
  return ids
}

// Played here before, but not in the last 30 days (the Players page's "Not played in 30 days" group).
export function driftingPlayers(bookings: InBooking[], splits: InSplit[], asOf: string, earlier?: Set<string>): string[] {
  const recent = playersOf(bookings, splits, addDays(asOf, -29), asOf)
  const before = playersOf(bookings, splits, addDays(asOf, -364), addDays(asOf, -30))
  for (const id of Array.from(earlier ?? [])) before.add(id)
  return Array.from(before).filter(id => !recent.has(id))
}

// The normal hourly price at a time (the middle one across the courts).
function typicalPrice(courts: InCourt[], date: string, startMin: number): number {
  const ps = courts.map(c => (isPeakTime(date, hm(startMin)) && c.price_per_hour_peak ? c.price_per_hour_peak : c.price_per_hour)).sort((a, b) => a - b)
  return ps.length ? ps[Math.floor((ps.length - 1) / 2)] : 0
}
const nextDateWithDow = (from: string, dow: number) => { let d = from; while (dowOf(d) !== dow) d = addDays(d, 1); return d }

// ---------------------------------------------------------------- monthly report

export type HeatCell = number | null
export type MonthlyReport = {
  month: string; label: string; prevLabel: string
  takings: number; prevTakings: number; diff: number; diffPct: number | null
  wonBack: { total: number; offers: number; waitlist: number; chased: number }
  onTable: { amount: number; emptyHours: number }
  courts: { id: string; name: string; pct: number; takings: number }[]; courtNote: string | null
  heat: { days: string[]; bands: string[]; cells: HeatCell[][] }; heatNote: string | null
  players: { played: number; playedPrev: number; fresh: number; freshPrev: number; drifting: number }
}

export const monthLabel = (month: string) => new Intl.DateTimeFormat('en-NZ', { month: 'long', timeZone: 'UTC' }).format(new Date(month + '-15T12:00:00Z'))
export const monthBounds = (month: string) => {
  const from = `${month}-01`
  const d = new Date(from + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0)
  return { from, to: d.toISOString().slice(0, 10) }
}
export const prevMonth = (month: string) => { const d = new Date(`${month}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7) }

const BANDS: [string, number, number][] = [['Morning', 0, 12 * 60], ['Midday', 12 * 60, 17 * 60], ['Evening', 17 * 60, 24 * 60]]
const HEAT_DAYS = [1, 2, 3, 4, 5, 6, 0]

// `earlierPlayers`: everyone who played at the club in the year before the month (to tell who is new).
export function buildMonthlyReport(i: {
  month: string; courts: InCourt[]; bookings: InBooking[]; splits: InSplit[]; waits: InWait[]; week: WeekHours | null | undefined
  earlierPlayers: Set<string>; prevEarlierPlayers: Set<string>
}): MonthlyReport {
  const { from, to } = monthBounds(i.month)
  const pm = prevMonth(i.month), pb = monthBounds(pm)
  const earnedIn = (a: string, b: string) => i.bookings.filter(x => x.date >= a && x.date <= b && EARNED(x.status))
  const sum = (rows: InBooking[]) => Math.round(rows.reduce((s, x) => s + num(x.price_nzd), 0))
  const month = earnedIn(from, to)
  const takings = sum(month), prevTakings = sum(earnedIn(pb.from, pb.to))

  // Won back: bookings made under a fill-it offer, bookings by someone the waitlist told about the time, and shares
  // paid after a reminder. A booking counts once.
  const offerRows = month.filter(b => b.offer_id)
  const waitRows = month.filter(b => !b.offer_id && b.user_id && i.waits.some(w => w.user_id === b.user_id && w.date === b.date && w.status === 'notified' && w.notified_at
    && toMin(w.start_time) < toMin(b.end_time) && toMin(w.start_time) + w.duration_minutes > toMin(b.start_time)
    && (!b.created_at || Date.parse(b.created_at) >= Date.parse(w.notified_at))))
  const monthIds = new Set(i.bookings.filter(b => b.date >= from && b.date <= to && OCCUPIES(b.status)).map(b => b.id))
  const chased = Math.round(i.splits.filter(s => s.status === 'paid' && num(s.reminder_count) > 0 && monthIds.has(s.booking_id)).reduce((t, s) => t + num(s.amount_nzd), 0))
  const offers = sum(offerRows), waitlist = sum(waitRows)

  const ps = pieces(i.courts, i.bookings, i.week, from, to)
  const emptyPeak = ps.filter(p => !p.booked && isPeakTime(p.date, hm(p.min)))
  const onTable = Math.round(emptyPeak.reduce((t, p) => t + ((p.court.price_per_hour_peak || p.court.price_per_hour) / 2), 0))

  const courts = i.courts.map(c => { const t = tally(ps.filter(p => p.court.id === c.id)); return { id: c.id, name: c.name, pct: pct(fill(t)), takings: Math.round(t.money) } })
  let courtNote: string | null = null
  if (courts.length >= 2) {
    const low = [...courts].sort((a, b) => a.takings - b.takings)[0]
    const others = courts.filter(c => c.id !== low.id)
    const avg = others.reduce((t, c) => t + c.takings, 0) / others.length
    const less = avg > 0 ? Math.round((1 - low.takings / avg) * 100) : 0
    if (less >= 20) courtNote = `${courtName(i.courts, low.id)} earned ${less}% less than the others.`
  }

  const cells: HeatCell[][] = BANDS.map(([, a, b]) => HEAT_DAYS.map(d => { const t = tally(ps.filter(p => p.dow === d && p.min >= a && p.min < b)); return t.sellable ? pct(fill(t)) : null }))
  const groups: { name: string; t: Tally }[] = []
  for (const [band, a, b] of BANDS) for (const [part, ds] of [['weekday', [1, 2, 3, 4, 5]], ['weekend', [0, 6]]] as const) {
    const t = tally(ps.filter(p => (ds as readonly number[]).includes(p.dow) && p.min >= a && p.min < b))
    if (t.sellable) groups.push({ name: `${part} ${band.toLowerCase()}s`, t })
  }
  groups.sort((x, y) => fill(y.t) - fill(x.t))
  const heatNote = groups.length >= 2 && fill(groups[0].t) > 0
    ? `Busiest: ${groups[0].name}, ${pct(fill(groups[0].t))}% full. Quietest: ${groups[groups.length - 1].name}, ${pct(fill(groups[groups.length - 1].t))}% full.`
    : null

  const played = playersOf(i.bookings, i.splits, from, to), playedPrev = playersOf(i.bookings, i.splits, pb.from, pb.to)
  return {
    month: i.month, label: monthLabel(i.month), prevLabel: monthLabel(pm),
    takings, prevTakings, diff: takings - prevTakings, diffPct: prevTakings > 0 ? Math.round(((takings - prevTakings) / prevTakings) * 100) : null,
    wonBack: { total: offers + waitlist + chased, offers, waitlist, chased },
    onTable: { amount: onTable, emptyHours: Math.round(emptyPeak.length / 2) },
    courts, courtNote,
    heat: { days: HEAT_DAYS.map(d => DAY_SHORT[d]), bands: BANDS.map(b => b[0]), cells }, heatNote,
    players: {
      played: played.size, playedPrev: playedPrev.size,
      fresh: Array.from(played).filter(id => !i.earlierPlayers.has(id)).length,
      freshPrev: Array.from(playedPrev).filter(id => !i.prevEarlierPlayers.has(id)).length,
      drifting: driftingPlayers(i.bookings, i.splits, to, i.earlierPlayers).length,
    },
  }
}

// "Court 4 (outdoor)" when its type differs from most courts, else "Court 4".
function courtName(courts: InCourt[], id: string): string {
  const c = courts.find(x => x.id === id)!
  const counts = new Map<string, number>()
  for (const x of courts) if (x.type) counts.set(x.type, (counts.get(x.type) ?? 0) + 1)
  const common = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0]
  return c.type && common && c.type !== common ? `${c.name} (${c.type.toLowerCase()})` : c.name
}

// ---------------------------------------------------------------- suggestions

export type TestSpec = { kind: PriceTest['kind']; title: string; court_id: string | null; days: number[] | null; start_time: string | null; end_time: string | null; change_per_hour: number }
export type Suggestion = {
  key: string; kind: 'quiet' | 'full' | 'court' | 'players'; tag: string; title: string; body: string
  now: number | null; likely: number | null; gain: number; biggest?: boolean
  test: TestSpec | null; players?: number
}

const roundTo5 = (n: number) => Math.max(5, Math.round(n / 5) * 5)
const MONTH = 30 / (SUGGESTION_WEEKS * 7)

export function buildSuggestions(i: {
  courts: InCourt[]; bookings: InBooking[]; splits: InSplit[]; waits: InWait[]; week: WeekHours | null | undefined
  today: string; tests: PriceTest[]; snoozed: Set<string>
  // The Players page's "Not played in 30 days" count, so both say the same number.
  quietPlayers?: number
  // The money sign: $ (NZ and Australia) or R (South Africa).
  sym?: string
}): Suggestion[] {
  const S = i.sym ?? '$'
  const to = addDays(i.today, -1), from = addDays(i.today, -SUGGESTION_WEEKS * 7)
  const ps = pieces(i.courts, i.bookings, i.week, from, to)
  const enough = enoughHistory(i.bookings, i.today)
  const running = i.tests.filter(t => t.status !== 'stopped' && (!t.ends_on || t.ends_on >= i.today))
  const out: Suggestion[] = []
  const windowTally = (days: number[], a: number, b: number) => tally(ps.filter(p => days.includes(p.dow) && p.min >= a && p.min < b))
  const hoursOf = (days: number[]) => {
    let open = 24 * 60, close = 0
    for (const d of days) { const h = dayHours(i.week, nextDateWithDow(i.today, d)); if (h) { open = Math.min(open, toMinutes(h.open)); close = Math.max(close, toMinutes(h.close)) } }
    return close > open ? { open, close } : null
  }

  // Quiet time: the emptiest four weekday hours before the evening.
  if (enough && !running.some(t => t.kind === 'quiet')) {
    const wd = [1, 2, 3, 4, 5], h = hoursOf(wd)
    let best: { a: number; b: number; t: Tally } | null = null
    if (h) for (let a = Math.ceil(h.open / 60) * 60; a + 240 <= Math.min(h.close, 17 * 60); a += 60) {
      const t = windowTally(wd, a, a + 240)
      if (t.sellable && (!best || fill(t) < fill(best.t))) best = { a, b: a + 240, t }
    }
    if (best && fill(best.t) < 0.35) {
      const price = typicalPrice(i.courts, nextDateWithDow(i.today, 2), best.a)
      const drop = Math.min(roundTo5(price * 0.2), price - 5)
      if (drop >= 5) {
        const now = Math.round(best.t.money * MONTH)
        const bookedHrs = (best.t.booked / 2) * MONTH, sellHrs = (best.t.sellable / 2) * MONTH
        const likelyHrs = Math.min(sellHrs * 0.9, bookedHrs + Math.max(bookedHrs * 0.5, sellHrs * 0.1))
        const likely = Math.round(likelyHrs * (price - drop) * (now > 0 && bookedHrs > 0 ? now / bookedHrs / price : 1))
        if (likely > now) out.push({
          key: `quiet:${hm(best.a)}-${hm(best.b)}`, kind: 'quiet', tag: 'Quiet time',
          title: `Weekdays ${clock12(best.a)} – ${clock12(best.b)}: ${S}${price} → ${S}${price - drop}`,
          body: `${pct(fill(best.t)) < 5 ? 'Hardly anyone books these hours' : `These hours are only ${pct(fill(best.t))}% full`}. A lower price usually brings in more bookings: we've estimated about half as many again.`,
          now, likely, gain: likely - now,
          test: { kind: 'quiet', title: `Weekdays ${clock12(best.a)} – ${clock12(best.b)}: ${S}${price} → ${S}${price - drop}`, court_id: null, days: wd, start_time: hm(best.a), end_time: hm(best.b), change_per_hour: -drop },
        })
      }
    }
  }

  // Always full: the fullest four hours on one day of the week.
  if (enough && !running.some(t => t.kind === 'full')) {
    let best: { d: number; a: number; b: number; t: Tally } | null = null
    for (const d of [0, 1, 2, 3, 4, 5, 6]) {
      const h = hoursOf([d]); if (!h) continue
      for (let a = Math.ceil(h.open / 60) * 60; a + 240 <= h.close; a += 60) {
        const t = windowTally([d], a, a + 240)
        if (t.sellable && (!best || fill(t) > fill(best.t))) best = { d, a, b: a + 240, t }
      }
    }
    if (best && fill(best.t) >= 0.85) {
      const price = typicalPrice(i.courts, nextDateWithDow(i.today, best.d), best.a)
      const rise = price >= 40 ? 10 : 5
      const since = addDays(i.today, -28)
      const waiting = new Set(i.waits.filter(w => w.date >= since && w.date < i.today && dowOf(w.date) === best!.d && toMin(w.start_time) >= best!.a && toMin(w.start_time) < best!.b).map(w => w.user_id)).size
      const now = Math.round(best.t.money * MONTH)
      const likely = Math.round(now * ((price + rise) / price) * 0.97)
      if (likely > now) out.push({
        key: `full:${best.d}:${hm(best.a)}-${hm(best.b)}`, kind: 'full', tag: 'Always full',
        title: `${DAY_PLURAL[best.d]} ${clock12(best.a)} – ${clock12(best.b)}: ${S}${price} → ${S}${price + rise}`,
        body: `${pct(fill(best.t))}% full${waiting ? `, and ${waiting} ${waiting === 1 ? 'person was' : 'people were'} on the waitlist last month` : ''}. A ${S}${rise} rise should keep it full.`,
        now, likely, gain: likely - now,
        test: { kind: 'full', title: `${DAY_PLURAL[best.d]} ${clock12(best.a)} – ${clock12(best.b)}: ${S}${price} → ${S}${price + rise}`, court_id: null, days: [best.d], start_time: hm(best.a), end_time: hm(best.b), change_per_hour: rise },
      })
    }
  }

  // A court that earns well below the others.
  if (enough && i.courts.length >= 2) {
    const per = i.courts.map(c => ({ c, money: tally(ps.filter(p => p.court.id === c.id)).money }))
    const low = [...per].sort((a, b) => a.money - b.money)[0]
    const avg = per.filter(x => x !== low).reduce((t, x) => t + x.money, 0) / (per.length - 1)
    const less = avg > 0 ? Math.round((1 - low.money / avg) * 100) : 0
    if (less >= 25 && !running.some(t => t.kind === 'court' && t.court_id === low.c.id)) {
      const off = low.c.price_per_hour >= 40 ? 10 : 5
      const name = courtName(i.courts, low.c.id)
      out.push({
        key: `court:${low.c.id}`, kind: 'court', tag: 'Court', title: `${name}: ${S}${off} off when it's free`,
        body: `Earns ${less}% less than your other courts. Players pick a court when it's cheaper.`,
        now: null, likely: null, gain: 0,
        test: { kind: 'court', title: `${name}: ${S}${off} off`, court_id: low.c.id, days: null, start_time: null, end_time: null, change_per_hour: -off },
      })
    }
  }

  // Players drifting away.
  const drifting = i.quietPlayers ?? driftingPlayers(i.bookings, i.splits, to).length
  if (drifting >= 3) out.push({
    key: 'players', kind: 'players', tag: 'Players', title: `${drifting} players haven't played in 30 days`,
    body: `Send them a "we miss you" message. A friendly nudge brings some of them back.`,
    now: null, likely: null, gain: 0, test: null, players: drifting,
  })

  const shown = out.filter(s => !i.snoozed.has(s.key))
  const top = shown.reduce<Suggestion | null>((b, s) => (s.gain > 0 && (!b || s.gain > b.gain) ? s : b), null)
  if (top) top.biggest = true
  return shown.sort((a, b) => b.gain - a.gain || order(a.kind) - order(b.kind))
}
// Enough booking history for price ideas: the first paid game at least four weeks ago, and enough of them lately.
// How many games count towards unlocking the price ideas (the "12 of 40 so far" on Ideas).
export function historyGames(bookings: InBooking[], today: string): number {
  const since = addDays(today, -SUGGESTION_WEEKS * 7)
  return bookings.filter(b => EARNED(b.status) && b.date < today && b.date >= since).length
}
export function enoughHistory(bookings: InBooking[], today: string): boolean {
  const since = addDays(today, -SUGGESTION_WEEKS * 7)
  const paid = bookings.filter(b => EARNED(b.status) && b.date < today)
  const recent = paid.filter(b => b.date >= since)
  const first = paid.reduce<string | null>((m, b) => (!m || b.date < m ? b.date : m), null)
  return recent.length >= MIN_BOOKINGS && !!first && first <= addDays(today, -MIN_HISTORY_DAYS)
}

// First clues (Ideas, before there is enough history for price ideas): plain facts from the same paid games the
// "13 so far" counts. Each one only shows when there is enough to say it; nothing here is an estimate.
export type Clue = { key: 'busy' | 'empty' | 'court' | 'back'; title: string; text: string }
export type Clues = { games: number; need: number; left: number; fourWeeks: boolean; list: Clue[] }
const span12 = (a: number, b: number) => ((a < 720) === (b < 720 || b === 1440) || (a >= 720 && b < 1440) ? `${clock12(a).replace(/ [ap]m$/, '')}\u2013${clock12(b)}` : `${clock12(a)} \u2013 ${clock12(b)}`)

export function firstClues(i: { courts: InCourt[]; bookings: InBooking[]; splits: InSplit[]; week: WeekHours | null | undefined; today: string }): Clues {
  const since = addDays(i.today, -SUGGESTION_WEEKS * 7)
  const paid = i.bookings.filter(b => EARNED(b.status) && b.date < i.today)
  const games = paid.filter(b => b.date >= since)
  const list: Clue[] = [], total = games.length, plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
  const fourWeeks = paid.some(b => b.date <= addDays(i.today, -MIN_HISTORY_DAYS))
  if (!total) return { games: 0, need: MIN_BOOKINGS, left: MIN_BOOKINGS, fourWeeks, list }
  const weekend = (d: string) => [0, 6].includes(dowOf(d))

  // Busiest: the three hours, on weekdays or at weekends, in which the most games started (two or more).
  let busy: { we: boolean; a: number; n: number } | null = null
  for (const we of [false, true]) for (let a = 0; a + 180 <= 1440; a += 60) {
    const n = games.filter(b => weekend(b.date) === we && toMin(b.start_time) >= a && toMin(b.start_time) < a + 180).length
    if (n >= 2 && (!busy || n > busy.n)) busy = { we, a: Math.min(...games.filter(b => weekend(b.date) === we && toMin(b.start_time) >= a && toMin(b.start_time) < a + 180).map(b => Math.floor(toMin(b.start_time) / 60) * 60)), n }
  }
  if (busy) list.push({ key: 'busy', title: 'Busiest so far', text: `${busy.we ? 'Weekends' : 'Weekdays'} ${span12(busy.a, Math.min(busy.a + 180, 1440))} \u00b7 ${busy.n} of your ${plural(total, 'game')}` })

  // Nobody's played yet: the longest stretch of opening hours (three or more) with no weekday game on any court, looking
  // at every past game loaded (not only the last eight weeks), so "yet" is true.
  const wd = [1, 2, 3, 4, 5].map(d => dayHours(i.week, nextDateWithDow(i.today, d))).filter((h): h is NonNullable<typeof h> => !!h)
  if (wd.length && i.courts.length) {
    const open = Math.max(...wd.map(h => toMinutes(h.open))), close = Math.min(...wd.map(h => toMinutes(h.close)))
    const used = (m: number) => paid.some(b => { const s = toMin(b.start_time), e = toMin(b.end_time) > s ? toMin(b.end_time) : 1440; return !weekend(b.date) && s < m + 60 && e > m })
    let best: [number, number] | null = null, a: number | null = null
    for (let m = Math.ceil(open / 60) * 60; m <= close; m += 60) {
      if (m + 60 <= close && !used(m)) { a ??= m; continue }
      if (a != null && m - a >= 180 && (!best || m - a > best[1] - best[0])) best = [a, m]
      a = null
    }
    if (best) list.push({ key: 'empty', title: 'Nobody\u2019s played yet', text: `Weekdays ${span12(best[0], best[1])} \u00b7 ${((best[1] - best[0]) / 60 * wd.length * i.courts.length).toLocaleString('en-NZ')} free court hours a week` })
  }

  // Least used court, when one or two stand out.
  if (i.courts.length >= 2) {
    const per = i.courts.map(c => ({ name: c.name, n: games.filter(b => b.court_id === c.id).length })), lo = Math.min(...per.map(c => c.n)), least = per.filter(c => c.n === lo)
    if (lo < Math.max(...per.map(c => c.n)) && least.length <= 2 && least.length < per.length) list.push({ key: 'court', title: 'Least used', text: `${least.map(c => c.name).join(' and ')} \u00b7 ${lo ? plural(lo, 'game') + (least.length > 1 ? ' each' : '') : 'no games yet'}` })
  }

  // Come back for more: people who played two or more of these games, bookers and the friends they shared with.
  const ids = new Set(games.map(b => b.id)), seen = new Map<string, Set<string>>()
  const add = (u: string | null, g: string) => { if (u) seen.set(u, (seen.get(u) ?? new Set()).add(g)) }
  games.forEach((b, k) => add(b.user_id, b.id ?? String(k))); i.splits.forEach(s => { if (ids.has(s.booking_id) && s.status !== 'cancelled') add(s.user_id, s.booking_id) })
  const again = Array.from(seen.values()).filter(g => g.size >= 2).length
  if (seen.size >= 2) list.push({ key: 'back', title: 'Come back for more', text: again === 2 && seen.size === 2 ? 'Both your players have played again' : again ? `${again === seen.size ? 'All' : `${again} of`} your ${seen.size} players have played again` : `None of your ${seen.size} players has been back yet` })
  return { games: total, need: MIN_BOOKINGS, left: Math.max(0, MIN_BOOKINGS - total), fourWeeks, list }
}
const order = (k: Suggestion['kind']) => ['quiet', 'full', 'court', 'players'].indexOf(k)

// The report's "ideas": the suggestions in a line each.
export function ideaLine(s: Suggestion, S = '$'): { title: string; sub: string } {
  if (s.kind === 'players') return { title: `Message the ${s.players ?? 0} drifting players`, sub: 'A friendly "we miss you" nudge brings some back' }
  return { title: s.title, sub: s.gain > 0 ? `Estimated +${S}${s.gain.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} a month` : s.body.split('. ')[0] + '.' }
}

// ---------------------------------------------------------------- how a test is going

export type TestProgress = {
  id: string; title: string; state: 'trying' | 'finished' | 'kept'; week: number; daysLeft: number
  fillBefore: number | null; fillNow: number | null; gain: number | null
}

// A test's times compared with the same times in the four weeks before it started.
export function testProgress(t: PriceTest, i: { courts: InCourt[]; bookings: InBooking[]; week: WeekHours | null | undefined; today: string }): TestProgress {
  const yesterday = addDays(i.today, -1)
  const end = t.ends_on && t.ends_on < yesterday ? t.ends_on : yesterday
  const covers = (p: Piece) => testCovers({ ...t, starts_on: '0000-01-01', ends_on: null }, p.court.id, p.date, p.min)
  const during = end >= t.starts_on ? tally(pieces(i.courts, i.bookings, i.week, t.starts_on, end).filter(covers)) : null
  const before = tally(pieces(i.courts, i.bookings, i.week, addDays(t.starts_on, -TEST_DAYS), addDays(t.starts_on, -1)).filter(covers))
  const elapsed = end >= t.starts_on ? daysBetween(t.starts_on, end) + 1 : 0
  const gain = during && elapsed > 0 ? Math.round(during.money - (before.money / TEST_DAYS) * elapsed) : null
  const state: TestProgress['state'] = t.status === 'kept' ? 'kept' : t.ends_on && t.ends_on < i.today ? 'finished' : 'trying'
  return {
    id: t.id, title: t.title, state,
    week: Math.min(4, Math.max(1, Math.ceil((daysBetween(t.starts_on, i.today) + 1) / 7))),
    daysLeft: t.ends_on ? Math.max(0, daysBetween(i.today, t.ends_on) + 1) : 0,
    fillBefore: before.sellable ? pct(fill(before)) : null,
    fillNow: during && during.sellable ? pct(fill(during)) : null,
    gain,
  }
}

// The tests worth showing: running, kept, or finished in the last two weeks (so the owner can still keep it).
export const visibleTests = (tests: PriceTest[], today: string) =>
  tests.filter(t => t.status === 'kept' || (t.status === 'trying' && (!t.ends_on || t.ends_on >= addDays(today, -14))))

// A new test from a suggestion: starts today, runs four weeks.
export const newTestDates = (today: string) => ({ starts_on: today, ends_on: addDays(today, TEST_DAYS - 1) })
