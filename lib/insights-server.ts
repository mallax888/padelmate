// Server-only: gathers a club's bookings, shares, waits and price tests for the monthly owner report and the
// pricing suggestions, and hands them to the pure rules in lib/insights.ts. Used by the two owner pages and the
// monthly job, so all three always agree.
import { currencyForVenueSlug, type CurrencyCode } from '@/lib/currency'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { venueClock } from '@/lib/today'
import { loadClubPlayers } from '@/lib/club-players-server'
import { filterPlayers } from '@/lib/club-players'
import { allRows } from '@/lib/paged'
import {
  addDays, buildMonthlyReport, buildSuggestions, enoughHistory, firstClues, historyGames, type Clues, ideaLine, monthBounds, prevMonth, testProgress, visibleTests,
  SUGGESTION_WEEKS, TEST_DAYS, type InBooking, type InCourt, type InSplit, type InWait, type MonthlyReport, type PriceTest, type Suggestion, type TestProgress,
} from '@/lib/insights'

const PAGE = 1000

// Every row of a query, a thousand at a time (the database hands back at most a thousand per request).
async function fetchAll<T>(make: () => any): Promise<{ rows: T[]; error: any }> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await make().range(from, from + PAGE - 1)
    if (error) return { rows, error }
    rows.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGE) return { rows, error: null }
  }
}

export const moneySign = (c: CurrencyCode) => (c === 'zar' ? 'R' : '$')
export const wholeMoney = (n: number, c: CurrencyCode) => `${n < 0 ? '−' : ''}${moneySign(c)}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export async function loadCourts(admin: any, slug: string): Promise<InCourt[]> {
  const { data } = await admin.from('courts').select('id, name, type, price_per_hour, price_per_hour_peak').eq('venue_slug', slug).eq('is_active', true).order('name')
  return ((data ?? []) as any[]).map(c => ({ id: c.id, name: c.name, type: c.type ?? null, price_per_hour: Number(c.price_per_hour) || 0, price_per_hour_peak: c.price_per_hour_peak != null ? Number(c.price_per_hour_peak) : null }))
}

async function loadBookings(admin: any, courtIds: string[], from: string, to: string): Promise<InBooking[]> {
  if (courtIds.length === 0) return []
  const make = (cols: string) => () => admin.from('bookings').select(cols).in('court_id', courtIds).gte('date', from).lte('date', to).order('id')
  let res = await fetchAll<any>(make('id, court_id, date, start_time, end_time, status, price_nzd, user_id, created_at, offer_id'))
  // Before the offers database change there is no offer_id column.
  if (res.error) res = await fetchAll<any>(make('id, court_id, date, start_time, end_time, status, price_nzd, user_id, created_at'))
  return res.rows.map(b => ({ ...b, start_time: String(b.start_time).slice(0, 5), end_time: String(b.end_time).slice(0, 5) }))
}

async function loadSplits(admin: any, bookingIds: string[]): Promise<InSplit[]> {
  const out: InSplit[] = []
  for (let i = 0; i < bookingIds.length; i += 200) {
    const ids = bookingIds.slice(i, i + 200)
    let { data, error } = await admin.from('booking_splits').select('booking_id, user_id, amount_nzd, status, reminder_count').in('booking_id', ids)
    if (error) ({ data } = await admin.from('booking_splits').select('booking_id, user_id, amount_nzd, status').in('booking_id', ids))
    out.push(...((data ?? []) as InSplit[]))
  }
  return out
}

async function loadWaits(admin: any, slug: string, from: string, to: string): Promise<InWait[]> {
  const { data, error } = await allRows(admin.from('waitlist').select('user_id, date, start_time, duration_minutes, status, notified_at').eq('venue_slug', slug).gte('date', from).lte('date', to))
  if (error) return []
  return ((data ?? []) as any[]).map(w => ({ ...w, start_time: String(w.start_time).slice(0, 5) }))
}

// A club's price tests (all of them, stopped ones included), or null before the 050 database change.
export async function loadAllTests(admin: any, slug: string): Promise<PriceTest[] | null> {
  const { data, error } = await admin.from('price_tests').select('*').eq('venue_slug', slug).order('created_at', { ascending: false })
  if (error) return null
  return ((data ?? []) as any[]).map(t => ({ ...t, start_time: t.start_time ? String(t.start_time).slice(0, 5) : null, end_time: t.end_time ? String(t.end_time).slice(0, 5) : null }))
}

async function loadSnoozed(admin: any, slug: string, today: string): Promise<Set<string>> {
  const { data, error } = await admin.from('suggestion_snoozes').select('key, until').eq('venue_slug', slug).gte('until', today)
  return new Set(error ? [] : ((data ?? []) as any[]).map(r => r.key as string))
}

export type LoadedSuggestions = {
  ready: boolean; today: string; currency: CurrencyCode
  // Whether the club has enough booking history for price ideas (lib/insights.ts enoughHistory).
  enough: boolean
  games: number
  clues: Clues // plain facts to show until there is enough history
  suggestions: Suggestion[]; tests: TestProgress[]; testsGain: number
}

// What Suggestions shows for a club: the ideas from its last eight weeks, and how each test is going.
export async function loadSuggestions(admin: any, slug: string, nowMs: number): Promise<LoadedSuggestions> {
  const today = venueClock(slug, nowMs).date
  const currency = currencyForVenueSlug(slug)
  const [courts, settings, allTests] = await Promise.all([loadCourts(admin, slug), loadVenueSettings(admin), loadAllTests(admin, slug)])
  const tests = allTests ?? []
  const shown = visibleTests(tests, today)
  const earliestTest = shown.reduce((m, t) => (t.starts_on < m ? t.starts_on : m), today)
  const from = [addDays(today, -SUGGESTION_WEEKS * 7), addDays(earliestTest, -TEST_DAYS)].sort()[0]
  const [bookings, waits, snoozed, club] = await Promise.all([
    loadBookings(admin, courts.map(c => c.id), from, today),
    loadWaits(admin, slug, addDays(today, -28), today),
    loadSnoozed(admin, slug, today),
    loadClubPlayers(admin, slug, nowMs).catch(() => null),
  ])
  const splits = await loadSplits(admin, bookings.map(b => b.id!).filter(Boolean))
  const week = weekFor(settings, slug)
  const quietPlayers = club ? filterPlayers(club.players as any, 'quiet', club.today).length : undefined
  const suggestions = buildSuggestions({ courts, bookings, splits, waits, week, today, tests, snoozed, quietPlayers, sym: moneySign(currency) })
  const progress = shown.map(t => testProgress(t, { courts, bookings, week, today }))
  return { ready: allTests !== null, enough: enoughHistory(bookings, today), games: historyGames(bookings, today), clues: firstClues({ courts, bookings, splits, week, today }), today, currency, suggestions, tests: progress, testsGain: progress.reduce((s, p) => s + (p.gain ?? 0), 0) }
}

export type LoadedReport = { report: MonthlyReport; ideas: { title: string; sub: string }[]; currency: CurrencyCode; hasCourts: boolean }

// A club's report for a month ('YYYY-MM'), with up to three ideas from the suggestions as they stand now.
export async function loadMonthlyReport(admin: any, slug: string, month: string, nowMs: number, withIdeas = true): Promise<LoadedReport> {
  const currency = currencyForVenueSlug(slug)
  const { to } = monthBounds(month)
  const pm = prevMonth(month), pfrom = monthBounds(pm).from
  const [courts, settings] = await Promise.all([loadCourts(admin, slug), loadVenueSettings(admin)])
  const ids = courts.map(c => c.id)
  const [bookings, earlierRows, waits] = await Promise.all([
    loadBookings(admin, ids, pfrom, to),
    ids.length ? fetchAll<any>(() => admin.from('bookings').select('user_id, date').in('court_id', ids).gte('date', addDays(pfrom, -365)).lt('date', pfrom).neq('status', 'cancelled').order('id')) : Promise.resolve({ rows: [], error: null }),
    loadWaits(admin, slug, pfrom, to),
  ])
  const splits = await loadSplits(admin, bookings.map(b => b.id!).filter(Boolean))
  // Who had played before each month: the year before it, from bookings (and the month before, for the earlier month).
  const before = (start: string) => {
    const set = new Set<string>()
    for (const r of earlierRows.rows) if (r.user_id && r.date >= addDays(start, -365) && r.date < start) set.add(r.user_id)
    for (const b of bookings) if (b.user_id && b.date < start && b.status !== 'cancelled' && b.status !== 'blocked') set.add(b.user_id)
    return set
  }
  const report = buildMonthlyReport({
    month, courts, bookings, splits, waits, week: weekFor(settings, slug),
    earlierPlayers: before(`${month}-01`), prevEarlierPlayers: before(pfrom),
  })
  const ideas = withIdeas ? (await loadSuggestions(admin, slug, nowMs)).suggestions.slice(0, 3).map(s => ideaLine(s, moneySign(currency))) : []
  return { report, ideas, currency, hasCourts: courts.length > 0 }
}

// The month a report covers by default: last month, in the club's own time.
export const lastMonthFor = (slug: string, nowMs: number) => prevMonth(venueClock(slug, nowMs).date.slice(0, 7))
