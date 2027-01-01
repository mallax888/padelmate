// Loads one club's rows for the investor numbers (lib/numbers.ts adds them up). Every read is best effort: a part that
// can't be read (an older database, say) counts as nothing rather than stopping the page.
import { entryTakings } from '@/lib/entry-takings'
import { venueClock } from '@/lib/today'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { loadCostsFor } from '@/lib/running-costs-server'
import { loadStatement } from '@/lib/fee-statement-server'
import { loadPlanRows, planStats } from '@/lib/club-plans'
import { effectivePlans } from '@/lib/plan-rules'
import { addMonths, computeNumbers, forManager, monthOf, spansFor, type Dated, type NBooking, type NSplit, type Numbers, type NumbersPeriod } from '@/lib/numbers'
import { allRows } from '@/lib/paged'

const PAGE = 1000

async function bookingsFor(admin: any, courtIds: string[], from: string, to: string): Promise<NBooking[]> {
  if (!courtIds.length) return []
  const rows: NBooking[] = []
  for (let page = 0; page < 60; page++) {
    const { data, error } = await admin.from('bookings')
      .select('id, court_id, date, start_time, end_time, status, price_nzd, refund_cents, coach_id, user_id')
      .in('court_id', courtIds).gte('date', from).lte('date', to).in('status', ['confirmed', 'completed', 'cancelled'])
      .order('id').range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data ?? []).length < PAGE) break
  }
  return rows
}

async function splitsFor(admin: any, bookingIds: string[]): Promise<NSplit[]> {
  const out: NSplit[] = []
  for (let k = 0; k < bookingIds.length; k += 300) {
    const { data } = await admin.from('booking_splits').select('booking_id, user_id').in('booking_id', bookingIds.slice(k, k + 300)).not('user_id', 'is', null)
    out.push(...((data ?? []) as NSplit[]))
  }
  return out
}

export async function loadBudget(admin: any, slug: string): Promise<Record<string, number> | null> {
  const { data, error } = await admin.from('venue_settings').select('budget').eq('venue_slug', slug).maybeSingle()
  if (error) return null // before database change 081
  const raw = (data?.budget ?? {}) as Record<string, unknown>
  const out: Record<string, number> = {}
  for (const [m, v] of Object.entries(raw)) if (/^\d{4}-\d{2}$/.test(m) && Number(v) > 0) out[m] = Number(v)
  return out
}

// What the club cost to set up (Club settings → Budget), for paying back the club. undefined: before database change 082.
export async function loadSetup(admin: any, slug: string): Promise<{ cost: number; before: number } | null | undefined> {
  const { data, error } = await admin.from('venue_settings').select('setup_cost, profit_before').eq('venue_slug', slug).maybeSingle()
  if (error) return undefined
  const cost = Number(data?.setup_cost) || 0
  return cost > 0 ? { cost, before: Number(data?.profit_before) || 0 } : null
}

// What the club's paid memberships bring in each month now.
export async function memberIncome(admin: any, slug: string, nowMs: number): Promise<number> {
  try { return (await planStats(admin, slug, effectivePlans(await loadPlanRows(admin, [slug]), slug), nowMs)).income } catch { return 0 }
}

// `investor` false (a manager): the running costs, set-up cost and fees are never even read, and the answer has no profit in it.
export async function loadNumbers(admin: any, slug: string, period: NumbersPeriod, nowMs: number, investor = true): Promise<{ numbers: Numbers; hasCourts: boolean; budgetReady: boolean; setupReady: boolean }> {
  const today = venueClock(slug, nowMs).date
  const { now } = spansFor(period, today)
  const setup = investor ? await loadSetup(admin, slug).catch(() => undefined) : undefined
  // Paying back the club counts every month since the club joined, so look further back when a set-up cost is set.
  const from = `${addMonths(monthOf(today), setup ? -36 : -15)}-01`
  const { data: courtRows } = await admin.from('courts').select('id, name').eq('venue_slug', slug).eq('is_active', true).order('name')
  const courts = ((courtRows ?? []) as any[]).map(c => ({ id: c.id as string, name: c.name as string }))
  const [settings, bookings, costs, budget] = await Promise.all([
    loadVenueSettings(admin), bookingsFor(admin, courts.map(c => c.id), from, today), investor ? loadCostsFor(admin, [slug]).catch(() => null) : Promise.resolve(null), loadBudget(admin, slug).catch(() => null),
  ])
  const splits = await splitsFor(admin, bookings.filter(b => b.status !== 'cancelled').map(b => b.id))

  // Memberships: what paid plans bring in each month, and plans that ended in the period
  let memberIncomeMonthly = 0, members = { active: 0, cancelled: 0 }
  try {
    const plans = effectivePlans(await loadPlanRows(admin, [slug]), slug)
    const st = await planStats(admin, slug, plans, nowMs)
    memberIncomeMonthly = st.income
    const { data: people } = await allRows(admin.from('profiles').select('id').eq('home_venue_slug', slug))
    const ids = ((people ?? []) as any[]).map(p => p.id as string)
    // Someone left when their plan ended and nothing came after it. A renewed plan leaves its old month behind as ended too.
    // Days are the club's own: a plan that ends on the morning of the 1st belongs to the new month, not the old one.
    const tz = timezoneForVenueSlug(slug), after = venueInstant(now.from, '00:00', tz).toISOString(), until = venueInstant(now.to, '23:59:59', tz).toISOString()
    const left = new Set<string>()
    for (let k = 0; k < ids.length; k += 300) {
      const { data } = await admin.from('membership_subscriptions').select('user_id, ends_at').eq('status', 'cancelled').is('granted_by', null)
        .gte('ends_at', after).lte('ends_at', until).in('user_id', ids.slice(k, k + 300))
      const ended = (data ?? []) as { user_id: string; ends_at: string }[]
      if (!ended.length) continue
      const { data: later } = await admin.from('membership_subscriptions').select('user_id, ends_at').in('user_id', Array.from(new Set(ended.map(r => r.user_id)))).gt('ends_at', after)
      for (const e of ended) if (!((later ?? []) as any[]).some(l => l.user_id === e.user_id && Date.parse(l.ends_at) > Date.parse(e.ends_at))) left.add(e.user_id)
    }
    const cancelled = left.size
    members = { active: st.paidMembers, cancelled }
  } catch { /* leave memberships out */ }

  // Paid tournament and league entries
  const entries: Dated[] = await entryTakings(admin, slug, from)

  // Racket and ball hire, by the game's date
  const hire: Dated[] = []
  try {
    const { data, error } = await admin.from('booking_hires').select('amount, bookings!inner(date)').eq('venue_slug', slug).eq('status', 'paid').gte('bookings.date', from)
    if (!error) for (const r of (data ?? []) as any[]) hire.push({ date: r.bookings.date, amount: Number(r.amount) || 0 })
  } catch { /* none */ }

  // PadelTech and card fees, month by month
  const fees: Record<string, number> = {}
  const feeMonths = new Set<string>()
  if (investor) for (let m = monthOf(now.from); m <= monthOf(now.to); m = addMonths(m, 1)) feeMonths.add(m)
  if (setup) {
    const first = bookings.filter(b => b.status !== 'cancelled').map(b => b.date).sort()[0]
    if (first) for (let m = monthOf(first); m <= monthOf(today); m = addMonths(m, 1)) feeMonths.add(m)
  }
  await Promise.all(Array.from(feeMonths).map(async m => {
    try { const st = await loadStatement(admin, slug, m); if (st) fees[m] = (st.totals.fee || 0) + (st.totals.stripeFee || 0) } catch { /* none */ }
  }))

  const numbers = computeNumbers({
    today, period, courts, week: weekFor(settings, slug), bookings, splits, memberIncomeMonthly, entries, hire,
    monthlyCosts: costs?.[slug]?.monthly ?? null, fees, budget: budget ?? {}, members, setup: setup ?? null,
  })
  return { numbers: investor ? numbers : forManager(numbers), hasCourts: courts.length > 0, budgetReady: budget !== null, setupReady: setup !== undefined }
}
