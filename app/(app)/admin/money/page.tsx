import { redirect } from 'next/navigation'
import { hireTakings } from '@/lib/hire-server'
import { entryTakings } from '@/lib/entry-takings'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { pickAdminClub } from '@/lib/admin-club-server'
import { covers } from '@/lib/team'
import { VENUES, getVenue } from '@/lib/venues'
import { currencyForVenueSlug } from '@/lib/currency'
import { venueClock, greetingFor } from '@/lib/today'
import { loadCostsFor } from '@/lib/running-costs-server'
import { mapUnpaidShares, unpaidSharesQuery } from '@/lib/unpaid-shares'
import { summariseUnpaidShares } from '@/lib/money-demand'
import { loadSuggestions, moneySign } from '@/lib/insights-server'
import { ideaLine } from '@/lib/insights'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { dayHours } from '@/lib/venue-hours'
import { PERIODS, addDays, computeMoneyTab, rangesFor, type Period, type TabBooking } from '@/lib/money-tab'
import { homePathFor, isManagerRole, isOwnerRole, modesFor, moneyLevel } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'
import { splitOn } from '@/lib/club-access'
import MoneyTab from '@/components/admin/MoneyTab'
import ManagerMoney from '@/components/admin/ManagerMoney'
import { loadBudget, memberIncome } from '@/lib/numbers-server'
import { spread } from '@/lib/numbers'
import PlayerPageNotice from '@/components/admin/PlayerPageNotice'
import { PLAYER_PAGES } from '@/lib/club-guard'
import { loadStartFacts } from '@/lib/owner-start-server'
import { ownerStart } from '@/lib/owner-start'
import OwnerStartCard from '@/components/admin/OwnerStartCard'

export const metadata = { title: 'Money' }
export const dynamic = 'force-dynamic'

const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)

// Every booking from `from` on (pages of 1000, so a busy club is never cut short).
async function loadBookings(admin: any, courtIds: string[], from: string, to: string): Promise<TabBooking[]> {
  if (!courtIds.length) return []
  const rows: TabBooking[] = []
  for (let page = 0; page < 50; page++) {
    const { data, error } = await admin.from('bookings')
      .select('id, date, status, price_nzd, payment_method, refund_cents, start_time, end_time, coach_id, regular_id, offer_id, notes, user_id')
      .in('court_id', courtIds).gte('date', from).lte('date', to).in('status', ['confirmed', 'completed']).order('id').range(page * 1000, page * 1000 + 999)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  return rows
}

export default async function MoneyPage({ searchParams }: { searchParams?: { venue?: string; p?: string; player?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/')
  const mode = currentMode(caller.role)
  // The whole business for an owner in Owner mode; the takings, never the profit, for a manager.
  const level = moneyLevel(caller.role, mode, caller.seesMoney)
  if (level === 'none') redirect(homePathFor(mode))
  const owner = level === 'full'

  const admin = createAdminClient() as any
  const { data: courtRows } = await admin.from('courts').select('id, venue_slug').eq('is_active', true)
  const withCourts = new Set(((courtRows ?? []) as any[]).map(c => c.venue_slug as string))
  const clubs = VENUES.filter(v => withCourts.has(v.slug) && covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => ({ slug: v.slug, name: v.name }))
  // A brand-new club has no courts yet: the owner goes through their set-up, a manager to Today.
  if (clubs.length === 0) redirect(isOwnerRole(caller.role) ? '/admin/welcome' : '/admin/today')
  const slug = await pickAdminClub(clubs.map(c => c.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })

  const period: Period = (PERIODS as string[]).includes(searchParams?.p ?? '') ? (searchParams!.p as Period) : 'month'
  const nowMs = Date.now()
  const today = venueClock(slug, nowMs).date
  const currency = currencyForVenueSlug(slug)
  const courtIds = ((courtRows ?? []) as any[]).filter(c => c.venue_slug === slug).map(c => c.id as string)

  // Far enough back for any period's comparison: the start of last month, or Monday of last week if that is earlier.
  const monday = addDays(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7))
  const prevMonthStart = addDays(today.slice(0, 8) + '01', -1).slice(0, 8) + '01'
  const from = [prevMonthStart, addDays(monday, -7)].sort()[0]

  // The owner's set-up (database 059): asked once, before the club's first booking; then a small card until it's running.
  const start = owner ? await loadStartFacts(admin, slug, await loadVenueSettings(admin)) : null
  if (start?.ready && !start.runBy && !start.firstBooking) redirect(`/admin/welcome?venue=${encodeURIComponent(slug)}`)
  const startPlan = start?.ready ? ownerStart(start) : null

  const [bookings, settings, costs, unpaidRes, idea, viaRes] = await Promise.all([
    loadBookings(admin, courtIds, from, today),
    loadVenueSettings(admin),
    owner ? loadCostsFor(admin, [slug]) : Promise.resolve(null),
    unpaidSharesQuery(admin, { venueSlug: slug }),
    owner ? loadSuggestions(admin, slug, nowMs).then(s => (s.suggestions[0] ? ideaLine(s.suggestions[0], moneySign(currency)) : null)).catch(() => null) : Promise.resolve(null),
    admin.from('profiles').select('id').eq('joined_via_venue', slug),
  ])
  // Open play games, among these bookings.
  const openPlay = new Set<string>()
  const ids = bookings.map(b => b.id)
  for (let k = 0; k < ids.length; k += 300) {
    const { data } = await admin.from('open_matches').select('booking_id').in('booking_id', ids.slice(k, k + 300))
    for (const r of (data ?? []) as any[]) openPlay.add(r.booking_id)
  }
  const viaLink = new Set<string>(viaRes.error ? [] : ((viaRes.data ?? []) as any[]).map(r => r.id as string))
  // Open court time per day (all courts), for "courts full".
  const week = weekFor(settings, slug)
  const capacity: Record<string, number> = {}
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const h = dayHours(week, d)
    capacity[d] = h ? Math.max(0, toMin(h.close) - toMin(h.open)) * courtIds.length : 0
  }

  const range = rangesFor(period, today).range
  const hire = await hireTakings(admin, slug, range.from, today).catch(() => null)
  // Tournament and league entries, by the day they were paid (the same sum Numbers uses).
  const paidEntries = (await entryTakings(admin, slug, range.from)).filter(e => e.date <= today)
  const entries = { count: paidEntries.length, amount: Math.round(paidEntries.reduce((t, e) => t + e.amount, 0) * 100) / 100 }
  const tab = computeMoneyTab({ period, today, bookings, openPlay, viaLink, capacity, monthlyCosts: owner ? (costs?.[slug]?.monthly ?? null) : null })
  const owed = summariseUnpaidShares(mapUnpaidShares(unpaidRes.data), slug, nowMs)
  // A manager's month against the club's budget. The budget covers all the income Numbers counts (games, memberships,
  // entries and hire), so this adds up the same way and the two pages agree.
  const goal = !owner && period === 'month' ? (await loadBudget(admin, slug).catch(() => null))?.[today.slice(0, 7)] ?? null : null
  const members = goal ? await memberIncome(admin, slug, nowMs) : 0
  const budget = goal ? { goal, income: Math.round(tab.money + entries.amount + (hire?.amount ?? 0) + spread(() => members, { ...range, label: '' })) } : null
  const playerPath = searchParams?.player && PLAYER_PAGES[searchParams.player] ? searchParams.player : null

  const hello = { greeting: greetingFor(venueClock(slug, nowMs).hour), name: (caller.name ?? '').split(' ')[0] || null,
    date: new Intl.DateTimeFormat('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(today + 'T12:00:00Z')) }
  const owedLines = { count: owed.count, total: owed.total, lines: owed.rows.slice(0, 8).map(r => ({ id: r.id, who: r.playerName, court: r.courtName, date: r.date, time: r.startTime, amount: r.amount })) }
  return (
    <>
      {playerPath && <div className="w-full max-w-[1100px] mx-auto"><PlayerPageNotice path={playerPath} name={PLAYER_PAGES[playerPath]} mode={owner ? 'Investor' : 'Manager'} /></div>}
      {!owner ? <ManagerMoney clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} currency={currency} tab={tab} budget={budget} owed={owedLines}
        people={new Set(owed.rows.map(r => r.playerName)).size} hire={hire} entries={entries} today={today} hello={hello} tagged={modesFor(caller.role, splitOn()).length > 1} />
      : <MoneyTab
        clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} currency={currency} tab={tab}
        owed={owedLines} hire={hire} entries={entries} idea={idea} modes={modesFor(caller.role, splitOn())} hello={hello}
        start={startPlan && !startPlan.allDone ? <OwnerStartCard plan={startPlan} links={{
          'run-by': `/admin/welcome?venue=${encodeURIComponent(slug)}`, bank: `/admin/setup?venue=${encodeURIComponent(slug)}#payouts`, manager: '/admin/team?add=1', starter: `/admin/starter?venue=${encodeURIComponent(slug)}`,
        }} /> : null}
      />}
    </>
  )
}
