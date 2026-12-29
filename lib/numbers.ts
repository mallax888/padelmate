// The club investor dashboard (/admin/numbers) and the monthly investor email: how full the courts are, what each
// court hour earns, where the money comes from, whether players come back, and how it compares with the plan.
// Pure: the server loads the rows, this adds them up. Money follows the Money tab's rule (a game counts by its date,
// whatever paid for it, less refunds), so the two pages always agree on court and coaching money.
import { isPeakTime } from '@/lib/pricing'
import type { WeekHours } from '@/lib/venue-hours'
import { dayHours, toMinutes } from '@/lib/venue-hours'

export type NumbersPeriod = 'month' | 'last' | '3m' | '12m'
export const NUMBERS_PERIODS: { key: NumbersPeriod; label: string }[] = [
  { key: 'month', label: 'This month' }, { key: 'last', label: 'Last month' }, { key: '3m', label: '3 months' }, { key: '12m', label: '12 months' },
]
export type Span = { from: string; to: string; days: number; label: string }

export type NBooking = { id: string; court_id: string; date: string; start_time: string; end_time: string; status: string; price_nzd: number | string | null; refund_cents?: number | null; coach_id?: string | null; user_id?: string | null }
export type NSplit = { booking_id: string; user_id: string | null }
export type NCourt = { id: string; name: string }
export type Dated = { date: string; amount: number }

export type NumbersInput = {
  today: string; period: NumbersPeriod
  courts: NCourt[]; week: WeekHours | null
  bookings: NBooking[] // earned and cancelled, from far enough back for cohorts
  splits: NSplit[]
  memberIncomeMonthly: number // what paid memberships bring in each month now
  entries: Dated[] // paid tournament and league entries
  hire: Dated[] // paid racket and ball hire, by the game's date
  monthlyCosts: number | null
  fees: Record<string, number> // PadelTech and card fees by month 'YYYY-MM'
  budget: Record<string, number> // the club's monthly revenue plan by month
  setup?: { cost: number; before: number } | null // what the club cost to set up, and profit made before PadelTech
  members: { active: number; cancelled: number } // paid memberships now, and ones ended in the period
}

// ------------------------------------------------------------------ dates

const pad = (n: number) => String(n).padStart(2, '0')
export function addDays(d: string, n: number): string { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
export const monthOf = (d: string) => d.slice(0, 7)
export function addMonths(m: string, n: number): string { const [y, mm] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mm - 1 + n, 1)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}` }
export const daysInMonth = (m: string) => { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm, 0)).getUTCDate() }
const monthEnd = (m: string) => `${m}-${pad(daysInMonth(m))}`
const spanDays = (from: string, to: string) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000) + 1
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`
const monthShort = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1].slice(0, 3)
const span = (from: string, to: string, label: string): Span => ({ from, to, days: spanDays(from, to), label })

// The period, and the one it's compared with (null: nothing fair to compare against).
export function spansFor(period: NumbersPeriod, today: string): { now: Span; before: Span | null } {
  const m = monthOf(today)
  if (period === 'month') {
    const day = Number(today.slice(8, 10)), pm = addMonths(m, -1)
    return { now: span(`${m}-01`, today, monthName(m)), before: span(`${pm}-01`, `${pm}-${pad(Math.min(day, daysInMonth(pm)))}`, monthShort(pm)) }
  }
  if (period === 'last') {
    const lm = addMonths(m, -1), pm = addMonths(m, -2)
    return { now: span(`${lm}-01`, monthEnd(lm), monthName(lm)), before: span(`${pm}-01`, monthEnd(pm), monthShort(pm)) }
  }
  const n = period === '3m' ? 3 : 12
  const first = addMonths(m, -n), last = addMonths(m, -1)
  const now = span(`${first}-01`, monthEnd(last), `${monthShort(first)} – ${monthShort(last)} ${last.slice(0, 4)}`)
  if (n === 12) return { now, before: null }
  const bFirst = addMonths(m, -2 * n), bLast = addMonths(m, -n - 1)
  return { now, before: span(`${bFirst}-01`, monthEnd(bLast), `the 3 months before`) }
}

// A monthly amount spread over the days of a span (each month by its own length).
export function spread(monthly: (m: string) => number, s: Span): number {
  let total = 0
  for (let m = monthOf(s.from); m <= monthOf(s.to); m = addMonths(m, 1)) {
    const a = s.from > `${m}-01` ? s.from : `${m}-01`, z = s.to < monthEnd(m) ? s.to : monthEnd(m)
    total += monthly(m) * spanDays(a, z) / daysInMonth(m)
  }
  return total
}

// ------------------------------------------------------------------ the sums

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const r2 = (n: number) => Math.round(n * 100) / 100
const EARNED = (s: string) => s === 'confirmed' || s === 'completed'
const value = (b: NBooking) => Math.max(0, num(b.price_nzd) - num(b.refund_cents) / 100)
const inSpan = (d: string, s: Span) => d >= s.from && d <= s.to
const change = (now: number, before: number | null) => (before && before > 0 ? Math.round((now - before) / before * 100) : null)
const tMin = (t: string) => toMinutes(String(t).slice(0, 5))

export type Stream = { key: 'courts' | 'coaching' | 'memberships' | 'events' | 'hire'; label: string; amount: number }
export const STREAM_LABEL: Record<Stream['key'], string> = { courts: 'Court bookings', coaching: 'Coaching', memberships: 'Memberships', events: 'Leagues & tournaments', hire: 'Racket & ball hire' }

export function revenueIn(i: NumbersInput, s: Span): { total: number; streams: Stream[]; onCourt: number } {
  let courts = 0, coaching = 0
  for (const b of i.bookings) if (EARNED(b.status) && inSpan(b.date, s)) { if (b.coach_id) coaching += value(b); else courts += value(b) }
  const memberships = spread(() => i.memberIncomeMonthly, s)
  const events = i.entries.filter(e => inSpan(e.date, s)).reduce((t, e) => t + e.amount, 0)
  const hire = i.hire.filter(e => inSpan(e.date, s)).reduce((t, e) => t + e.amount, 0)
  const streams: Stream[] = (['courts', 'coaching', 'memberships', 'events', 'hire'] as const).map(key => ({ key, label: STREAM_LABEL[key], amount: r2({ courts, coaching, memberships, events, hire }[key]) }))
  return { total: r2(courts + coaching + memberships + events + hire), streams, onCourt: r2(courts + coaching) }
}

export type Occupancy = { pct: number | null; peak: number | null; offPeak: number | null; openHours: number; perCourt: { id: string; name: string; pct: number | null }[]; hours: number[]; heat: (number | null)[][] }

// How much of the open court time was booked: overall, peak and off-peak, court by court, and by weekday and hour.
export function occupancyIn(i: Pick<NumbersInput, 'bookings' | 'courts' | 'week'>, s: Span): Occupancy {
  const capC = new Map<string, number>(), bookedC = new Map<string, number>()
  let cap = 0, booked = 0, capPeak = 0, bookedPeak = 0
  const heatCap: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0)), heatBooked: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0))
  const usedHours = new Set<number>()
  const byDayCourt = new Map<string, NBooking[]>()
  for (const b of i.bookings) if (EARNED(b.status) && inSpan(b.date, s)) { const k = `${b.date}|${b.court_id}`; byDayCourt.set(k, [...(byDayCourt.get(k) ?? []), b]) }
  for (let d = s.from; d <= s.to; d = addDays(d, 1)) {
    const h = dayHours(i.week, d)
    if (!h) continue
    const open = toMinutes(h.open), close = toMinutes(h.close)
    const wd = (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7
    for (let hr = Math.floor(open / 60); hr * 60 < close; hr++) {
      const a = Math.max(open, hr * 60), z = Math.min(close, hr * 60 + 60)
      if (z <= a) continue
      usedHours.add(hr)
      const peak = isPeakTime(d, `${pad(hr)}:00`)
      for (const c of i.courts) {
        const capM = z - a
        let bm = 0
        for (const b of byDayCourt.get(`${d}|${c.id}`) ?? []) bm += Math.max(0, Math.min(z, tMin(b.end_time) || 0) - Math.max(a, tMin(b.start_time)))
        bm = Math.min(bm, capM)
        cap += capM; booked += bm
        capC.set(c.id, (capC.get(c.id) ?? 0) + capM); bookedC.set(c.id, (bookedC.get(c.id) ?? 0) + bm)
        if (peak) { capPeak += capM; bookedPeak += bm }
        heatCap[wd][hr] += capM; heatBooked[wd][hr] += bm
      }
    }
  }
  const pct = (b: number, c: number) => (c > 0 ? Math.round(b / c * 100) : null)
  const hours = Array.from(usedHours).sort((a, b) => a - b)
  return {
    pct: pct(booked, cap), peak: pct(bookedPeak, capPeak), offPeak: pct(booked - bookedPeak, cap - capPeak), openHours: Math.round(cap / 60),
    perCourt: i.courts.map(c => ({ id: c.id, name: c.name, pct: pct(bookedC.get(c.id) ?? 0, capC.get(c.id) ?? 0) })),
    hours, heat: heatCap.map((row, wd) => hours.map(hr => pct(heatBooked[wd][hr], row[hr]))),
  }
}

// Who played (the booker and everyone with a share), and how many games each.
export function playersIn(i: Pick<NumbersInput, 'bookings'>, s: Span, sharers: Map<string, string[]>): Map<string, number> {
  const games = new Map<string, number>()
  for (const b of i.bookings) {
    if (!EARNED(b.status) || !inSpan(b.date, s)) continue
    const who = new Set<string>([...(b.user_id ? [b.user_id] : []), ...(sharers.get(b.id) ?? [])])
    who.forEach(u => games.set(u, (games.get(u) ?? 0) + 1))
  }
  return games
}

export type Cohort = { month: string; label: string; players: number; kept: (number | null)[] }
export type Highlight = { best: string; worst: string }
export type QuietBusy = { label: string; pct: number }

export type Numbers = {
  period: NumbersPeriod; span: Span; before: Span | null
  revenue: { total: number; before: number | null; change: number | null; streams: Stream[]; budget: number | null; vsBudget: number | null }
  occupancy: Occupancy & { before: number | null; change: number | null }
  perHour: { value: number | null; before: number | null; change: number | null }
  players: { active: number; fresh: number; before: number | null; change: number | null }
  comeBack: { pct: number | null; before: number | null; change: number | null }
  /** null: a manager, who is never sent profit, costs, fees or payback. */
  profit: { value: number | null; costs: number | null; fees: number; margin: number | null } | null
  cohorts: Cohort[]
  memberChurn: number | null
  cancellations: number | null
  series: { month: string; label: string; actual: number; budget: number | null }[]
  busiest: QuietBusy | null; quietest: QuietBusy | null
  highlight: Highlight
  payback: Payback | null
}

const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`

// The busiest and quietest three-hour stretch on weekdays (Monday to Friday), by how full it was.
export function stretches(o: Occupancy): { busiest: QuietBusy | null; quietest: QuietBusy | null } {
  const avg = o.hours.map((_, k) => { const v = o.heat.slice(0, 5).map(r => r[k]).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null })
  let best: { k: number; v: number } | null = null, worst: { k: number; v: number } | null = null
  for (let k = 0; k + 3 <= avg.length; k++) {
    const w = avg.slice(k, k + 3)
    if (w.some(x => x == null) || o.hours[k + 2] - o.hours[k] !== 2) continue
    const v = (w as number[]).reduce((a, b) => a + b, 0) / 3
    if (!best || v > best.v) best = { k, v }
    if (!worst || v < worst.v) worst = { k, v }
  }
  const lab = (k: number) => `Weekdays ${hourLabel(o.hours[k]).replace(/am|pm/, m => (o.hours[k] < 12) === (o.hours[k] + 3 < 12) ? '' : m)}–${hourLabel(o.hours[k] + 3)}`
  return { busiest: best ? { label: lab(best.k), pct: Math.round(best.v) } : null, quietest: worst ? { label: lab(worst.k), pct: Math.round(worst.v) } : null }
}

// Paying back the club (return on investment): how much of the set-up cost the club's profit has paid back since it
// joined PadelTech (plus any profit the owner says it made before), when it will all be back at the average profit of
// the last three full months, and the return a year. Profit is the Numbers page's: revenue less running costs and fees.
export type Payback = {
  cost: number; before: number
  ready: boolean // false: running costs aren't set, so there is no profit to count
  back: number; pct: number
  monthly: number | null // average profit a month over the last (up to) three full months; null before a full month
  monthsLeft: number | null // 0 when it's all back; null when profit isn't paying it back
  by: string | null // "April 2028"
  yearly: number | null // return a year, %
  since: string | null // "July 2026": the first month counted
}

export function paybackFor(i: NumbersInput): Payback | null {
  if (!i.setup || !(i.setup.cost > 0)) return null
  const cost = i.setup.cost, before = i.setup.before > 0 ? i.setup.before : 0
  if (!(i.monthlyCosts && i.monthlyCosts > 0)) return { cost, before, ready: false, back: before, pct: Math.max(0, Math.round(before / cost * 100)), monthly: null, monthsLeft: null, by: null, yearly: null, since: null }
  const dates = [...i.bookings.filter(b => EARNED(b.status)).map(b => b.date), ...i.entries.map(e => e.date), ...i.hire.map(e => e.date)].filter(d => d <= i.today).sort()
  const todayM = monthOf(i.today)
  const profits: { month: string; profit: number; full: boolean }[] = []
  if (dates.length) {
    for (let m = monthOf(dates[0]); m <= todayM; m = addMonths(m, 1)) {
      const s = span(`${m}-01`, m === todayM ? i.today : monthEnd(m), m)
      const costs = i.monthlyCosts * s.days / daysInMonth(m)
      profits.push({ month: m, profit: revenueIn(i, s).total - costs - (i.fees[m] ?? 0), full: m < todayM })
    }
  }
  const back = r2(before + profits.reduce((t, p) => t + p.profit, 0))
  const full = profits.filter(p => p.full).slice(-3)
  const monthly = full.length ? r2(full.reduce((t, p) => t + p.profit, 0) / full.length) : null
  const left = cost - back
  const monthsLeft = left <= 0 ? 0 : monthly != null && monthly > 0 ? Math.ceil(left / monthly) : null
  return {
    cost, before, ready: true, back, pct: Math.max(0, Math.round(back / cost * 100)), monthly, monthsLeft,
    by: monthsLeft != null && monthsLeft > 0 ? monthName(addMonths(todayM, monthsLeft)) : null,
    yearly: monthly != null ? Math.round(monthly * 12 / cost * 100) : null,
    since: profits.length ? monthName(profits[0].month) : null,
  }
}

export function computeNumbers(i: NumbersInput): Numbers {
  const { now, before } = spansFor(i.period, i.today)
  const sharers = new Map<string, string[]>()
  for (const s of i.splits) if (s.user_id) sharers.set(s.booking_id, [...(sharers.get(s.booking_id) ?? []), s.user_id])

  const rev = revenueIn(i, now), revB = before ? revenueIn(i, before) : null
  const budgetMonths = Object.keys(i.budget).filter(m => (i.budget[m] ?? 0) > 0)
  const covered = budgetMonths.length > 0 && (() => { for (let m = monthOf(now.from); m <= monthOf(now.to); m = addMonths(m, 1)) if (!(i.budget[m] > 0)) return false; return true })()
  const budget = covered ? r2(spread(m => i.budget[m] ?? 0, now)) : null

  const occ = occupancyIn(i, now), occB = before ? occupancyIn(i, before) : null
  const perHour = occ.openHours > 0 ? r2(rev.onCourt / occ.openHours) : null
  const perHourB = revB && occB && occB.openHours > 0 ? r2(revB.onCourt / occB.openHours) : null

  const games = playersIn(i, now, sharers), gamesB = before ? playersIn(i, before, sharers) : null
  // First game each player played, in everything loaded
  const firstSeen = new Map<string, string>()
  for (const b of [...i.bookings].filter(b => EARNED(b.status)).sort((x, y) => x.date.localeCompare(y.date))) {
    for (const u of [...(b.user_id ? [b.user_id] : []), ...(sharers.get(b.id) ?? [])]) if (!firstSeen.has(u)) firstSeen.set(u, b.date)
  }
  const fresh = Array.from(games.keys()).filter(u => inSpan(firstSeen.get(u) ?? '', now)).length
  const back = (g: Map<string, number>) => (g.size ? Math.round(Array.from(g.values()).filter(n => n >= 2).length / g.size * 100) : null)
  const comeBack = back(games), comeBackB = gamesB ? back(gamesB) : null

  const costs = i.monthlyCosts && i.monthlyCosts > 0 ? r2(spread(() => i.monthlyCosts!, now)) : null
  let fees = 0
  for (let m = monthOf(now.from); m <= monthOf(now.to); m = addMonths(m, 1)) fees += i.fees[m] ?? 0
  fees = r2(fees)
  const profit = costs !== null ? r2(rev.total - costs - fees) : null

  // Do new players stick: the four months up to the period's last month
  const endM = monthOf(now.to), todayM = monthOf(i.today)
  const monthPlayers = (m: string) => playersIn(i, span(`${m}-01`, monthEnd(m), m), sharers)
  const cohorts: Cohort[] = [3, 2, 1, 0].map(k => {
    const m = addMonths(endM, -k)
    const newbies = Array.from(firstSeen.entries()).filter(([, d]) => monthOf(d) === m).map(([u]) => u)
    const kept = [1, 2, 3].map(j => {
      const later = addMonths(m, j)
      if (later > todayM || !newbies.length) return null
      const p = monthPlayers(later)
      return Math.round(newbies.filter(u => p.has(u)).length / newbies.length * 100)
    })
    return { month: m, label: monthShort(m), players: newbies.length, kept }
  })

  const cancelled = i.bookings.filter(b => b.status === 'cancelled' && inSpan(b.date, now)).length
  const earned = i.bookings.filter(b => EARNED(b.status) && inSpan(b.date, now)).length
  const series = [5, 4, 3, 2, 1, 0].map(k => {
    const m = addMonths(endM, -k), s = span(`${m}-01`, m === todayM ? i.today : monthEnd(m), m)
    return { month: m, label: monthShort(m), actual: revenueIn(i, s).total, budget: i.budget[m] > 0 ? r2(i.budget[m] * (m === todayM ? s.days / daysInMonth(m) : 1)) : null }
  })
  const { busiest, quietest } = stretches(occ)

  const n: Numbers = {
    period: i.period, span: now, before,
    revenue: { total: rev.total, before: revB?.total ?? null, change: change(rev.total, revB?.total ?? null), streams: rev.streams.filter(x => x.amount > 0).sort((a, b) => b.amount - a.amount), budget, vsBudget: budget ? Math.round((rev.total - budget) / budget * 100) : null },
    occupancy: { ...occ, before: occB?.pct ?? null, change: occ.pct != null && occB?.pct != null ? occ.pct - occB.pct : null },
    perHour: { value: perHour, before: perHourB, change: perHour != null && perHourB != null ? r2(perHour - perHourB) : null },
    players: { active: games.size, fresh, before: gamesB?.size ?? null, change: change(games.size, gamesB?.size ?? null) },
    comeBack: { pct: comeBack, before: comeBackB, change: comeBack != null && comeBackB != null ? comeBack - comeBackB : null },
    // A margin only means something on a profit; a loss shows as the loss alone (never "−28000% margin")
    profit: { value: profit, costs, fees, margin: profit != null && profit >= 0 && rev.total > 0 ? Math.round(profit / rev.total * 100) : null },
    cohorts,
    memberChurn: i.members.active + i.members.cancelled > 0 ? Math.round(i.members.cancelled / (i.members.active + i.members.cancelled) * 1000) / 10 : null,
    cancellations: earned + cancelled > 0 ? Math.round(cancelled / (earned + cancelled) * 1000) / 10 : null,
    series, busiest, quietest,
    highlight: { best: '', worst: '' },
    payback: paybackFor(i),
  }
  n.highlight = highlights(n)
  return n
}

// The best and worst of the period, in a line each, for the email and the top of the page.
export function highlights(n: Numbers, sign = '$'): Highlight {
  const money = (v: number) => `${sign}${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : Math.round(v)}`
  // In order of what an investor cares about most: the plan, then revenue, how full, players.
  const goods: [number, string][] = [], bads: [number, string][] = []
  const vs = n.before ? `on ${n.before.label}` : ''
  if (n.revenue.vsBudget != null) (n.revenue.vsBudget >= 0 ? goods : bads).push([4, n.revenue.vsBudget >= 0 ? `Revenue ${money(n.revenue.total)}, ${n.revenue.vsBudget}% ahead of budget` : `Revenue ${money(n.revenue.total)}, ${-n.revenue.vsBudget}% behind budget`])
  if (n.revenue.change != null && n.revenue.change !== 0) (n.revenue.change > 0 ? goods : bads).push([3, `Revenue ${n.revenue.change > 0 ? 'up' : 'down'} ${Math.abs(n.revenue.change)}% ${vs}`])
  if (n.occupancy.change != null && n.occupancy.change !== 0) (n.occupancy.change > 0 ? goods : bads).push([2, `Courts ${n.occupancy.pct}% full, ${n.occupancy.change > 0 ? 'up' : 'down'} ${Math.abs(n.occupancy.change)} points`])
  if (n.players.change != null && n.players.change !== 0) (n.players.change > 0 ? goods : bads).push([1, `${n.players.active} players, ${n.players.change > 0 ? 'up' : 'down'} ${Math.abs(n.players.change)}%${n.players.fresh ? ` (${n.players.fresh} new)` : ''}`])
  const second = n.revenue.streams.find(s => s.key !== 'courts')
  goods.sort((a, b) => b[0] - a[0]); bads.sort((a, b) => b[0] - a[0])
  const best = goods[0]?.[1] ?? (second ? `${second.label} brought in ${money(second.amount)}` : `${n.players.active} players played`)
  const worst = bads[0]?.[1] ?? (n.quietest ? `${n.quietest.label} are only ${n.quietest.pct}% full` : 'Nothing went backwards')
  return { best, worst }
}

// The numbers as a spreadsheet (Download).
// What a manager is sent: the same numbers without the investor's part (profit, running costs, fees and payback).
export const forManager = (n: Numbers): Numbers => ({ ...n, profit: null, payback: null })

export function numbersCsv(n: Numbers, club: string): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const rows: unknown[][] = [
    ['Club', club], ['Period', `${n.span.from} to ${n.span.to}`], [],
    ['Measure', 'Value', 'Before', 'Change'],
    ['Revenue', n.revenue.total, n.revenue.before ?? '', n.revenue.change != null ? `${n.revenue.change}%` : ''],
    ['Budget', n.revenue.budget ?? '', '', n.revenue.vsBudget != null ? `${n.revenue.vsBudget}%` : ''],
    ['Courts full %', n.occupancy.pct ?? '', n.occupancy.before ?? '', n.occupancy.change ?? ''],
    ['Peak full %', n.occupancy.peak ?? ''], ['Off-peak full %', n.occupancy.offPeak ?? ''], ['Court hours open', n.occupancy.openHours],
    ['Revenue per available court hour', n.perHour.value ?? '', n.perHour.before ?? '', n.perHour.change ?? ''],
    ['Active players', n.players.active, n.players.before ?? '', n.players.change != null ? `${n.players.change}%` : ''], ['New players', n.players.fresh],
    ['Came back (2+ games) %', n.comeBack.pct ?? '', n.comeBack.before ?? '', n.comeBack.change ?? ''],
    ...(n.profit ? [['Running costs', n.profit.costs ?? ''], ['Fees', n.profit.fees], ['Profit', n.profit.value ?? ''], ['Margin %', n.profit.margin ?? '']] : []),
    ['Member churn %', n.memberChurn ?? ''], ['Cancellations %', n.cancellations ?? ''],
    ...(n.payback ? [['Set-up cost', n.payback.cost], ['Paid back so far', n.payback.ready ? n.payback.back : ''], ['Paid back %', n.payback.ready ? n.payback.pct : ''],
      ['Profit a month (last 3 full months)', n.payback.monthly ?? ''], ['Return a year %', n.payback.yearly ?? ''], ['All paid back by', n.payback.monthsLeft === 0 ? 'Paid back' : n.payback.by ?? '']] : []), [],
    ['Income by stream'], ...n.revenue.streams.map(s => [s.label, s.amount]), [],
    ['Courts'], ...n.occupancy.perCourt.map(c => [c.name, c.pct != null ? `${c.pct}%` : '']), [],
    ['Month', 'Revenue', 'Budget'], ...n.series.map(s => [s.month, s.actual, s.budget ?? '']),
  ]
  return rows.map(r => r.map(q).join(',')).join('\n') + '\n'
}
