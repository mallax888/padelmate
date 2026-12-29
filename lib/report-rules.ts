// The numbers behind the Reports tab and its exports: which days a period covers, the period
// just before it for comparison, the totals and breakdowns, and the CSV files. Pure functions
// (the clock is passed in, nothing touches the database) so they are tested on their own.
import { addDays, format, parseISO, startOfMonth, endOfMonth, subMonths } from 'date-fns'
import { timezoneForVenueSlug } from '@/lib/timezone'

export type PeriodKey = '7' | '30' | '60' | '90' | 'thisMonth' | 'lastMonth'
export const PERIOD_OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: '7', label: '7 days' }, { key: '30', label: '30 days' }, { key: '60', label: '60 days' }, { key: '90', label: '90 days' },
  { key: 'thisMonth', label: 'This month' }, { key: 'lastMonth', label: 'Last month' },
]
// How far back the report needs bookings, to compare even the longest period with the one before.
export const REPORT_HISTORY_DAYS = 190

export type DateRange = { from: string; to: string; days: number }
const ymd = (d: Date) => format(d, 'yyyy-MM-dd')
const spanDays = (from: string, to: string) => Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 86400000) + 1

export function periodRange(key: PeriodKey, todayStr: string): DateRange {
  const today = parseISO(todayStr)
  if (key === 'thisMonth') { const from = ymd(startOfMonth(today)); return { from, to: todayStr, days: spanDays(from, todayStr) } }
  if (key === 'lastMonth') {
    const m = subMonths(today, 1); const from = ymd(startOfMonth(m)), to = ymd(endOfMonth(m))
    return { from, to, days: spanDays(from, to) }
  }
  const days = Number(key)
  return { from: ymd(addDays(today, -(days - 1))), to: todayStr, days }
}

// The same number of days straight before: the fair thing to compare a period with.
export function previousRange(r: DateRange): DateRange {
  const to = ymd(addDays(parseISO(r.from), -1))
  return { from: ymd(addDays(parseISO(to), -(r.days - 1))), to, days: r.days }
}

// "1 to 30 December", "15 November to 14 December", with the year only when it isn't this one.
export function rangeWords(r: DateRange, todayStr: string): string {
  const a = parseISO(r.from), b = parseISO(r.to), year = (d: Date) => (ymd(d).slice(0, 4) === todayStr.slice(0, 4) ? '' : ` ${format(d, 'yyyy')}`)
  const sameMonth = r.from.slice(0, 7) === r.to.slice(0, 7), sameYear = r.from.slice(0, 4) === r.to.slice(0, 4)
  return `${format(a, sameMonth ? 'd' : 'd MMMM')}${sameYear ? '' : year(a)} to ${format(b, 'd MMMM')}${year(b)}`
}

// The ways people paid, in the few words a club owner uses. The Excel file keeps every method apart.
export const PAID_GROUPS = [
  { key: 'card', label: 'Card in the app', methods: ['card'] }, { key: 'wallet', label: 'Wallet and gift cards', methods: ['credits', 'gift'] },
  { key: 'member', label: 'Membership', methods: ['membership_allowance'] }, { key: 'desk', label: 'At the desk', methods: ['counter'] },
] as const
export type PaidGroup = { key: string; label: string; revenue: number; bookings: number }
export function paidGroups(byMethod: Summary['byMethod']): PaidGroup[] {
  const known = new Set<string>(PAID_GROUPS.flatMap(g => [...g.methods]))
  const add = (key: string, label: string, rows: Summary['byMethod']): PaidGroup => ({ key, label, revenue: round2(rows.reduce((t, m) => t + m.revenue, 0)), bookings: rows.reduce((t, m) => t + m.bookings, 0) })
  return [...PAID_GROUPS.map(g => add(g.key, g.label, byMethod.filter(m => (g.methods as readonly string[]).includes(m.method)))), add('other', 'Other', byMethod.filter(m => !known.has(m.method)))].filter(g => g.bookings > 0)
}

export type FinancialCreditTx = { created_at: string; amount: number; type: string }
export type ReportRow = {
  id?: string
  date: string
  start_time: string
  status: string
  amount: number // in the club's own currency
  payment_method: string
  stripe_payment_id: string | null
  created_at?: string | null
  court_name: string
  end_time?: string
  duration_minutes?: number
  member_email?: string | null
  member_id: string | null
  member_name: string
  plan: string // the member's plan, already named
}

const EARNED = (b: ReportRow) => b.status === 'confirmed' || b.status === 'completed'
const inRange = (date: string, r: DateRange) => date >= r.from && date <= r.to
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const weekdayName = (date: string): string => WEEKDAYS[parseISO(date).getDay()]

export type Summary = {
  revenue: number
  bookings: number
  average: number
  cancelled: number // paid by card and later cancelled: an estimate of what went back
  byDay: { date: string; revenue: number; bookings: number }[]
  byCourt: { name: string; revenue: number; bookings: number }[]
  byMethod: { method: string; revenue: number; bookings: number }[]
  topMembers: { name: string; plan: string; bookings: number; spent: number }[]
  bestWeekday: { name: string; revenue: number } | null
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function summarise(rows: ReportRow[], range: DateRange): Summary {
  const earned = rows.filter(b => EARNED(b) && inRange(b.date, range))
  const revenue = round2(earned.reduce((s, b) => s + (b.amount || 0), 0))
  const cancelled = round2(rows.filter(b => b.status === 'cancelled' && b.stripe_payment_id && inRange(b.date, range)).reduce((s, b) => s + (b.amount || 0), 0))

  const days = new Map<string, { revenue: number; bookings: number }>()
  for (let i = 0; i < range.days; i++) days.set(ymd(addDays(parseISO(range.from), i)), { revenue: 0, bookings: 0 })
  const group = <K extends string>(key: (b: ReportRow) => K) => {
    const m = new Map<K, { revenue: number; bookings: number }>()
    for (const b of earned) { const g = m.get(key(b)) ?? { revenue: 0, bookings: 0 }; g.revenue += b.amount || 0; g.bookings += 1; m.set(key(b), g) }
    return m
  }
  for (const b of earned) { const d = days.get(b.date); if (d) { d.revenue += b.amount || 0; d.bookings += 1 } }
  const sorted = <T extends { revenue: number }>(a: T[]) => a.sort((x, y) => y.revenue - x.revenue)

  const members = new Map<string, { name: string; plan: string; bookings: number; spent: number }>()
  for (const b of earned) {
    const k = b.member_id ?? `name:${b.member_name}`
    const m = members.get(k) ?? { name: b.member_name, plan: b.plan, bookings: 0, spent: 0 }
    m.bookings += 1; m.spent += b.amount || 0; members.set(k, m)
  }
  const byWeekday = new Map<string, number>()
  for (const b of earned) byWeekday.set(weekdayName(b.date), (byWeekday.get(weekdayName(b.date)) ?? 0) + (b.amount || 0))
  const best = Array.from(byWeekday.entries()).sort((a, b) => b[1] - a[1] || WEEKDAYS.indexOf(a[0]) - WEEKDAYS.indexOf(b[0]))[0]

  return {
    revenue, bookings: earned.length, average: earned.length ? round2(revenue / earned.length) : 0, cancelled,
    byDay: Array.from(days.entries()).map(([date, v]) => ({ date, revenue: round2(v.revenue), bookings: v.bookings })),
    byCourt: sorted(Array.from(group(b => b.court_name).entries()).map(([name, v]) => ({ name, revenue: round2(v.revenue), bookings: v.bookings }))),
    byMethod: sorted(Array.from(group(b => b.payment_method).entries()).map(([method, v]) => ({ method, revenue: round2(v.revenue), bookings: v.bookings }))),
    topMembers: Array.from(members.values()).filter(m => m.name !== '—').map(m => ({ ...m, spent: round2(m.spent) })).sort((a, b) => b.spent - a.spent || b.bookings - a.bookings || a.name.localeCompare(b.name)).slice(0, 5),
    bestWeekday: best && best[1] > 0 ? { name: best[0], revenue: round2(best[1]) } : null,
  }
}

export type Change = { pct: number | null; dir: 'up' | 'down' | 'flat' | 'new' | 'none' }
// How much a figure moved since the period before. No earlier figure to compare with is "new" (or "none" when both are zero).
export function change(current: number, previous: number): Change {
  if (previous === 0) return current === 0 ? { pct: null, dir: 'none' } : { pct: null, dir: 'new' }
  const pct = Math.round(((current - previous) / previous) * 100)
  return { pct, dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' }
}
// In words. A tiny starting figure makes a silly percentage (▲ 4600%), so past +200% the earlier figure is shown instead.
export function describeChange(c: Change, previousText?: string): string {
  if (c.dir === 'none') return 'Nothing in either period'
  if (c.dir === 'new') return 'Up from nothing in the period before'
  if (c.dir === 'flat') return 'No change'
  if (c.dir === 'up' && (c.pct as number) > 200 && previousText) return `▲ from ${previousText}`
  return `${c.dir === 'up' ? '▲' : '▼'} ${Math.abs(c.pct as number)}%`
}

// ---------------------------------------------------------------- CSV

// A spreadsheet runs a cell that starts with = + - or @ as a formula, and names come from sign-ups, so
// text columns are defused by putting a quote in front.
export const csvText = (v: unknown): string => {
  let s = String(v ?? '')
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}
const csvNum = (n: number) => n.toFixed(2)
const BOM = '﻿' // so Excel reads names with accents properly

export const PAYMENT_LABELS: Record<string, string> = { card: 'Card', credits: 'Session credits', membership_allowance: 'Membership allowance', staff_block: 'Staff block', gift: 'Gift credit', counter: 'At the counter' }
export const paymentLabel = (m: string): string => PAYMENT_LABELS[m] ?? m

// The day it was booked, at the club (not London), as YYYY-MM-DD.
export const bookedOnDay = (iso: string | null | undefined, venueSlug: string): string => {
  if (!iso) return ''
  const t = new Date(iso)
  return Number.isNaN(t.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(venueSlug) }).format(t)
}
// 17 Aug 2026: no US or NZ day/month mix-up in a spreadsheet.
export const niceDate = (ymdStr: string): string => (ymdStr ? format(parseISO(ymdStr), 'd MMM yyyy') : '')

// Every booking in the period, cancelled ones included (staff blocks are not bookings), oldest first. The "raw data".
export function rawBookings(rows: ReportRow[], range: DateRange): ReportRow[] {
  return rows.filter(b => inRange(b.date, range) && b.status !== 'blocked')
    .sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time))
}
export const statusLabel = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '')
// "Booked at" as a clock time at the club.
export const bookedAtTime = (iso: string | null | undefined, venueSlug: string): string => {
  if (!iso) return ''
  const t = new Date(iso)
  return Number.isNaN(t.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { timeZone: timezoneForVenueSlug(venueSlug), hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
}
export const RAW_HEADER = ['Date', 'Day', 'Start', 'End', 'Minutes', 'Club', 'Court', 'Member', 'Email', 'Plan', 'Status', 'Amount', 'Currency', 'Paid with', 'Booked on', 'Booked at', 'Payment reference', 'Booking ID']

export function detailedCsv(rows: ReportRow[], range: DateRange, opts: { clubName: string; venueSlug: string; currency: string }): string {
  const lines = rawBookings(rows, range).map(b => [
    niceDate(b.date), weekdayName(b.date).slice(0, 3), b.start_time?.slice(0, 5) ?? '', b.end_time?.slice(0, 5) ?? '', b.duration_minutes ?? '',
    csvText(opts.clubName), csvText(b.court_name), csvText(b.member_name), csvText(b.member_email ?? ''), csvText(b.plan),
    statusLabel(b.status), csvNum(b.amount || 0), opts.currency.toUpperCase(), csvText(paymentLabel(b.payment_method)),
    niceDate(bookedOnDay(b.created_at, opts.venueSlug)), bookedAtTime(b.created_at, opts.venueSlug), csvText(b.stripe_payment_id ?? ''), csvText(b.id ?? ''),
  ].join(','))
  return BOM + [RAW_HEADER.join(','), ...lines].join('\n')
}
