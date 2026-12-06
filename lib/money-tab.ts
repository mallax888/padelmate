// The Money tab: one place for a club's money, for owners (Today · Week · Month, the whole business) and for managers
// the owner trusts with it (Today · This week, what they act on). Pure: the page loads rows, this adds them up.
//
// Money in   = the value of the games in the period (by the game's date), however they were paid: card, gift card,
//              session credits, membership, or at the desk. Prepaid money (gift cards, credit packs) counts when it is
//              used, never when it is bought, so nothing is counted twice. Less anything refunded on a game that went ahead.
// Money out  = the club's monthly running costs, spread over the days of the period so far (owners only).

export type Period = 'today' | 'week' | 'month'
export const OWNER_PERIODS: Period[] = ['today', 'week', 'month']
export const MANAGER_PERIODS: Period[] = ['today', 'week']

export type TabBooking = {
  id: string; date: string; status: string; price_nzd: number | string | null
  payment_method?: string | null; refund_cents?: number | null; start_time?: string; end_time?: string
  coach_id?: string | null; regular_id?: string | null; offer_id?: string | null; notes?: string | null; user_id?: string | null
}

export const PAY_KINDS = ['card', 'gift', 'credits', 'membership', 'desk'] as const
export type PayKind = typeof PAY_KINDS[number]
export const PAY_LABEL: Record<PayKind, string> = { card: 'Card in the app', gift: 'Gift cards', credits: 'Session credits', membership: 'Membership', desk: 'Paid at the desk' }

export const SOURCES = ['app', 'regulars', 'link', 'open', 'lessons', 'offers', 'walkin'] as const
export type Source = typeof SOURCES[number]
export const SOURCE_LABEL: Record<Source, string> = { app: 'PadelMate app', regulars: 'Regulars', link: 'Club booking link', open: 'Open play', lessons: 'Lessons', offers: 'Fill-it offers', walkin: 'Walk-ins' }

export type Range = { from: string; to: string; days: number }
export type Bar = { label: string; now: number; before: number; partial: boolean }
export type Tally = { money: number; bookings: number; minutes: number }
export type MoneyTab = {
  period: Period; range: Range; prevRange: Range; prevLabel: string
  money: number; prevMoney: number; moneyChange: number | null
  bookings: number; prevBookings: number; bookingsChange: number | null
  full: number | null; prevFull: number | null; fullChange: number | null // % of open court time booked
  paid: { kind: PayKind; amount: number }[]
  sources: { source: Source; count: number }[]
  bars: Bar[]; barsLabel: string
  costs: number | null; left: number | null; answer: 'yes' | 'not-yet' | 'set-costs'
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const r2 = (n: number) => Math.round(n * 100) / 100
const EARNED = (s: string) => s === 'confirmed' || s === 'completed'
const toMin = (t?: string) => (t ? parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10) : 0)
const pct = (now: number, before: number) => (before > 0 ? Math.round((now - before) / before * 100) : null)

export function addDays(d: string, n: number): string {
  const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10)
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000) + 1
const daysInMonth = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate()
const weekday = (d: string) => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7 // Monday 0
const monthLong = (d: string) => new Intl.DateTimeFormat('en-NZ', { month: 'long', timeZone: 'UTC' }).format(new Date(d.slice(0, 7) + '-15T12:00:00Z'))
const dayShort = (d: string) => new Intl.DateTimeFormat('en-NZ', { weekday: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'))

// The period so far, and the same stretch of the one before it (yesterday-last-week for Today, so a Saturday is
// compared with a Saturday).
export function rangesFor(period: Period, today: string): { range: Range; prevRange: Range; prevLabel: string } {
  if (period === 'today') {
    const p = addDays(today, -7)
    return { range: { from: today, to: today, days: 1 }, prevRange: { from: p, to: p, days: 1 }, prevLabel: `last ${dayShort(today)}` }
  }
  if (period === 'week') {
    const from = addDays(today, -weekday(today)); const days = weekday(today) + 1
    return { range: { from, to: today, days }, prevRange: { from: addDays(from, -7), to: addDays(today, -7), days }, prevLabel: 'last week' }
  }
  const from = today.slice(0, 8) + '01'
  const prevFrom = addDays(from, -1).slice(0, 8) + '01'
  const prevTo = prevFrom.slice(0, 8) + String(Math.min(Number(today.slice(8, 10)), daysInMonth(prevFrom))).padStart(2, '0')
  return { range: { from, to: today, days: Number(today.slice(8, 10)) }, prevRange: { from: prevFrom, to: prevTo, days: daysBetween(prevFrom, prevTo) }, prevLabel: monthLong(prevFrom) }
}

export function payKind(b: TabBooking): PayKind {
  switch (b.payment_method) {
    case 'gift': return 'gift'
    case 'credits': return 'credits'
    case 'membership_allowance': return 'membership'
    case 'counter': return 'desk'
    default: return 'card'
  }
}

// Where a booking came from, most telling first.
export function sourceOf(b: TabBooking, openPlay: Set<string>, viaLink: Set<string>): Source {
  if (b.coach_id) return 'lessons'
  if (b.regular_id) return 'regulars'
  if (b.offer_id) return 'offers'
  if (/^Walk-in: /.test(b.notes ?? '')) return 'walkin'
  if (openPlay.has(b.id)) return 'open'
  if (b.user_id && viaLink.has(b.user_id)) return 'link'
  return 'app'
}

const value = (b: TabBooking) => Math.max(0, num(b.price_nzd) - num(b.refund_cents) / 100)

function tally(rows: TabBooking[], r: Range): Tally {
  let money = 0, bookings = 0, minutes = 0
  for (const b of rows) {
    if (b.date < r.from || b.date > r.to || !EARNED(b.status)) continue
    money += value(b); bookings++; minutes += Math.max(0, toMin(b.end_time) - toMin(b.start_time))
  }
  return { money: r2(money), bookings, minutes }
}

const capacityIn = (cap: Record<string, number>, r: Range) => {
  let t = 0; for (let d = r.from; d <= r.to; d = addDays(d, 1)) t += cap[d] ?? 0; return t
}

// `capacity`: minutes of open court time per date (all courts), for "courts full". `monthlyCosts` null: not set,
// or a manager (who never sees costs).
export function computeMoneyTab(i: {
  period: Period; today: string; bookings: TabBooking[]; openPlay: Set<string>; viaLink: Set<string>
  capacity: Record<string, number>; monthlyCosts: number | null
}): MoneyTab {
  const { range, prevRange, prevLabel } = rangesFor(i.period, i.today)
  const now = tally(i.bookings, range), before = tally(i.bookings, prevRange)
  const capNow = capacityIn(i.capacity, range), capBefore = capacityIn(i.capacity, prevRange)
  const full = capNow > 0 ? Math.min(100, Math.round(now.minutes / capNow * 100)) : null
  const prevFull = capBefore > 0 ? Math.min(100, Math.round(before.minutes / capBefore * 100)) : null

  const inRange = i.bookings.filter(b => b.date >= range.from && b.date <= range.to && EARNED(b.status))
  const paidBy = new Map<PayKind, number>()
  const bySource = new Map<Source, number>()
  for (const b of inRange) {
    paidBy.set(payKind(b), (paidBy.get(payKind(b)) ?? 0) + value(b))
    const s = sourceOf(b, i.openPlay, i.viaLink); bySource.set(s, (bySource.get(s) ?? 0) + 1)
  }
  const paid = PAY_KINDS.map(kind => ({ kind, amount: r2(paidBy.get(kind) ?? 0) })).filter(p => p.amount > 0).sort((a, b) => b.amount - a.amount)
  const sources = SOURCES.map(source => ({ source, count: bySource.get(source) ?? 0 })).filter(s => s.count > 0).sort((a, b) => b.count - a.count)

  // Bars: Today and Week show the days of this week against last week's; Month shows its weeks against last month's.
  let bars: Bar[] = [], barsLabel = ''
  if (i.period === 'month') {
    barsLabel = `${monthLong(range.from)} week by week, against ${prevLabel}`
    const starts = [1, 8, 15, 22, 29].filter(d => d <= daysInMonth(range.from))
    bars = starts.map((d, k) => {
      const end = Math.min((starts[k + 1] ?? 32) - 1, daysInMonth(range.from))
      const a: Range = { from: range.from.slice(0, 8) + String(d).padStart(2, '0'), to: range.from.slice(0, 8) + String(end).padStart(2, '0'), days: end - d + 1 }
      const pEnd = Math.min(end, daysInMonth(prevRange.from))
      const p: Range = d > daysInMonth(prevRange.from) ? { from: '9999-12-31', to: '9999-12-31', days: 0 } : { from: prevRange.from.slice(0, 8) + String(d).padStart(2, '0'), to: prevRange.from.slice(0, 8) + String(pEnd).padStart(2, '0'), days: pEnd - d + 1 }
      return { label: `${d}–${end}`, now: a.from > i.today ? 0 : tally(i.bookings, { ...a, to: a.to < i.today ? a.to : i.today }).money, before: tally(i.bookings, p).money, partial: a.from <= i.today && i.today < a.to }
    })
  } else {
    barsLabel = 'This week, day by day, against last week'
    const mon = addDays(i.today, -weekday(i.today))
    bars = Array.from({ length: 7 }, (_, k) => {
      const d = addDays(mon, k), p = addDays(d, -7)
      return { label: dayShort(d), now: d > i.today ? 0 : tally(i.bookings, { from: d, to: d, days: 1 }).money, before: tally(i.bookings, { from: p, to: p, days: 1 }).money, partial: d === i.today }
    })
  }

  const monthly = i.monthlyCosts && i.monthlyCosts > 0 ? i.monthlyCosts : null
  const costs = monthly ? r2(monthly * range.days / daysInMonth(i.today)) : null
  const left = costs !== null ? r2(now.money - costs) : null

  return {
    period: i.period, range, prevRange, prevLabel,
    money: now.money, prevMoney: before.money, moneyChange: pct(now.money, before.money),
    bookings: now.bookings, prevBookings: before.bookings, bookingsChange: pct(now.bookings, before.bookings),
    full, prevFull, fullChange: full !== null && prevFull !== null ? full - prevFull : null,
    paid, sources, bars, barsLabel,
    costs, left, answer: left === null ? 'set-costs' : left >= 0 ? 'yes' : 'not-yet',
  }
}
