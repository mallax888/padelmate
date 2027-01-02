import { venueClock } from '@/lib/today'
import { createServerClient } from '@/lib/supabase-server'
import { pickAdminClub } from '@/lib/admin-club-server'
import { withWalkInNames } from '@/lib/walk-in'
import { redirect } from 'next/navigation'
import AdminDashboard from '@/components/admin/AdminDashboard'
import { REPORT_HISTORY_DAYS } from '@/lib/report-rules'
import { allRows } from '@/lib/paged'
import { localDateStr } from '@/lib/utils'
import { addDays, format } from 'date-fns'
import { VENUES, COUNTRIES } from '@/lib/venues'
import { countOwing, mapUnpaidShares, owingQuery, unpaidSharesQuery } from '@/lib/unpaid-shares'
import { ADMIN_TABS, homePathFor, moneyLevel, tabsFor } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'
import { loadVenueSettings } from '@/lib/venue-settings'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadWaitlistDemand, loadWaitingNow } from '@/lib/waitlist'
import { loadOfferRows } from '@/lib/offers'
import { loadPlanRows } from '@/lib/club-plans'
import { loadCostsFor } from '@/lib/running-costs-server'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Club dashboard' }

export default async function AdminPage({ searchParams }: { searchParams?: { tab?: string; venue?: string; plan?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()

  // Profiles hide contact details from other players, so the club team's own reads of member details go through the
  // server's own access, scoped below exactly as the access rules scope them.
  const { data: profile } = await createAdminClient()
    .from('profiles')
    .select('*')
    .eq('id', session!.user.id)
    .single()

  if (!profile || !['staff','admin'].includes((profile as any).role)) {
    redirect('/')
  }

  // A manager opens Board, Bookings and Members, and Busy times and Takings when they see the money; anything else
  // sends them back to their home screen.
  const mode = currentMode((profile as any).role)
  const level = moneyLevel((profile as any).role, mode, !!(profile as any).sees_money)
  const isOwner = level === 'full', takings = level !== 'none'
  const requestedTab = searchParams?.tab
  // Members now lives on Players (one list of people). Old links land there, on the same plan.
  if (requestedTab === 'members') {
    const qs = new URLSearchParams({ seg: 'members' })
    if (searchParams?.venue) qs.set('venue', searchParams.venue)
    if (searchParams?.plan) qs.set('plan', searchParams.plan)
    redirect(`/players?${qs.toString()}`)
  }
  // Courts has its own page, the same one managers use.
  if (requestedTab === 'courts') redirect(`/admin/courts${searchParams?.venue ? `?venue=${encodeURIComponent(searchParams.venue)}` : ''}`)
  if (requestedTab && (ADMIN_TABS as readonly string[]).includes(requestedTab) && !(tabsFor(level) as readonly string[]).includes(requestedTab)) {
    redirect(homePathFor(mode))
  }

  // What someone may not see isn't just hidden, it is never sent: without the money, no takings, credit records or
  // amounts owed; for a manager with it, still no running costs, offers to send or prices on the Board.

  // A scoped club manager (managed_venue_slug set) only ever sees their own
  // venue's data here -- RLS backs this up for writes (see
  // 017_country_scoped_staff.sql), but courts/bookings also have public
  // read policies (any member needs to see every venue's availability to
  // book), so cross-venue rows aren't blocked by RLS alone for reads.
  // Filtering explicitly here is what actually restricts Admin's own view.
  // An unscoped staff/admin (the default) is unaffected.
  const managedVenueSlug: string | null = (profile as any).managed_venue_slug ?? null

  // Broader than managed_venue_slug: a club owner scoped to a whole country
  // (no specific venue) manages every venue in that country but should
  // never see another country's data -- e.g. a real NZ club owner
  // shouldn't see South Africa's bookings/members/revenue just because
  // this deployment also hosts other countries' clubs. Only takes effect
  // when managed_venue_slug isn't already set (that's the narrower scope).
  const managedCountry: string | null = (profile as any).managed_country ?? null
  const managedCountryVenueSlugs: string[] | null =
    !managedVenueSlug && managedCountry
      ? VENUES.filter(v => COUNTRIES.find(c => c.name === managedCountry)?.regions.includes(v.region)).map(v => v.slug)
      : null

  // Bounded on the past only (no upper bound) -- a row-count limit ordered
  // oldest-first would silently show ancient history once a club passes
  // that many bookings ever, freezing the whole Board/Bookings view and the
  // stat cards on stale data instead of anything current or upcoming.
  const ninetyDaysAgo = format(addDays(new Date(), -90), 'yyyy-MM-dd')

  let bookingsQuery = supabase
    .from('bookings')
    .select('*, profiles(full_name, membership_tier), courts!inner(name, type, venue_slug)')
    .gte('date', ninetyDaysAgo)
    .order('date', { ascending: true })
    .order('start_time', { ascending: true })
  let courtsQuery = supabase.from('courts').select('*').order('name')
  let membersQuery = createAdminClient()
    .from('profiles')
    .select('*')
    .eq('role', 'member')
    .order('created_at', { ascending: false })

  // Same 90-day bound as bookingsQuery, for the Reports tab's credits
  // issued/used/refunded figures. credit_transactions isn't tied to a
  // venue directly -- scoped the same way its own RLS policy scopes it
  // (see 017_country_scoped_staff.sql): by the transacting member's
  // home_venue_slug.
  let creditTxQuery = supabase
    .from('credit_transactions')
    .select('created_at, amount, type, profiles!inner(home_venue_slug)')
    .gte('created_at', ninetyDaysAgo)

  // The Reports tab compares each period with the one before it, so it needs about twice as far
  // back as the 90 days above. Owners only (it holds money), scoped like the other admin queries.
  let reportQuery = createAdminClient()
    .from('bookings')
    .select('id, user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, created_at, profiles(full_name, email, membership_tier), courts!inner(name, venue_slug)')
    .gte('date', format(addDays(new Date(), -REPORT_HISTORY_DAYS), 'yyyy-MM-dd'))
    .order('date', { ascending: true })

  // Who shared those games, so Busy times counts everyone who played and not only whoever booked (as Numbers does).
  let splitsQuery = createAdminClient()
    .from('booking_splits')
    .select('id, booking_id, user_id, bookings!inner(date, courts!inner(venue_slug))')
    .not('user_id', 'is', null)
    .gte('bookings.date', format(addDays(new Date(), -REPORT_HISTORY_DAYS), 'yyyy-MM-dd'))

  // Which bookings are also public "find a game" matches -- open_matches
  // carries venue_slug directly, so it's scoped the same simple way courts
  // are, no join needed. Used purely to colour those cells differently on
  // the Board (see AdminDashboard) so staff can tell an open-to-anyone
  // booking apart from a private one at a glance.
  let openMatchesQuery = supabase
    .from('open_matches')
    .select('booking_id')
    .gte('date', ninetyDaysAgo)
    .not('booking_id', 'is', null)

  // Scoped like the other admin queries (see lib/unpaid-shares.ts).
  // The service client: players' access rule only shows a share to whoever owes it or booked the game, so read as the
  // owner this missed every other player's unpaid share. Scoped to the clubs this person manages.
  const unpaidSharesQ = unpaidSharesQuery(createAdminClient(), { venueSlug: managedVenueSlug, venueSlugs: managedCountryVenueSlugs })
  // From yesterday, whatever country the club is in; a game already played owes nothing.
  const owingQ = owingQuery(createAdminClient(), { venueSlug: managedVenueSlug, venueSlugs: managedCountryVenueSlugs }, format(addDays(new Date(), -1), 'yyyy-MM-dd'))

  if (managedVenueSlug) {
    bookingsQuery = bookingsQuery.eq('courts.venue_slug', managedVenueSlug)
    courtsQuery = courtsQuery.eq('venue_slug', managedVenueSlug)
    membersQuery = membersQuery.eq('home_venue_slug', managedVenueSlug)
    creditTxQuery = creditTxQuery.eq('profiles.home_venue_slug', managedVenueSlug)
    openMatchesQuery = openMatchesQuery.eq('venue_slug', managedVenueSlug)
    reportQuery = reportQuery.eq('courts.venue_slug', managedVenueSlug)
    splitsQuery = splitsQuery.eq('bookings.courts.venue_slug', managedVenueSlug)
  } else if (managedCountryVenueSlugs) {
    bookingsQuery = bookingsQuery.in('courts.venue_slug', managedCountryVenueSlugs)
    courtsQuery = courtsQuery.in('venue_slug', managedCountryVenueSlugs)
    membersQuery = membersQuery.in('home_venue_slug', managedCountryVenueSlugs)
    creditTxQuery = creditTxQuery.in('profiles.home_venue_slug', managedCountryVenueSlugs)
    openMatchesQuery = openMatchesQuery.in('venue_slug', managedCountryVenueSlugs)
    reportQuery = reportQuery.in('courts.venue_slug', managedCountryVenueSlugs)
    splitsQuery = splitsQuery.in('bookings.courts.venue_slug', managedCountryVenueSlugs)
  }

  // These four do not depend on the big read below, so they load while it does.
  const scopeSlugs = managedVenueSlug ? [managedVenueSlug] : managedCountryVenueSlugs ?? null
  const extrasP = Promise.all([
    takings ? loadWaitlistDemand(createAdminClient(), scopeSlugs) : Promise.resolve(null),
    isOwner ? loadOfferRows(createAdminClient(), scopeSlugs) : Promise.resolve(null),
    loadPlanRows(createAdminClient(), scopeSlugs),
    loadVenueSettings(supabase),
    isOwner ? loadCostsFor(createAdminClient(), scopeSlugs) : Promise.resolve(null),
    loadWaitingNow(createAdminClient(), scopeSlugs),
  ])
  extrasP.catch(() => {})

  const [{ data: bookings }, { data: members }, { data: courts }, { data: creditTxRows }, { data: openMatchRows }, { data: unpaidShareRows }, { data: reportRows }, { data: splitRows }, { data: owingRows }] = await Promise.all([
    allRows(bookingsQuery), // sorted by date, so without every page a busy club's newest games would be the ones missing
    allRows(membersQuery),
    courtsQuery,
    allRows(creditTxQuery),
    allRows(openMatchesQuery),
    unpaidSharesQ,
    takings ? allRows(reportQuery) : Promise.resolve({ data: [] as any[] }),
    takings ? allRows(splitsQuery) : Promise.resolve({ data: [] as any[] }),
    allRows(owingQ),
  ])

  const unpaidShares = takings ? mapUnpaidShares(unpaidShareRows) : []

  // Owners only: how many people waited for full times (null hides the card), the offers they have sent and what came of them
  // (null hides the Fill it buttons), the membership plans for the clubs this person covers (null before the club plans change),
  // and the clubs' opening hours.
  const [waitDemand, offers, plans, venueSettings, runningCosts, waitingNow] = await extrasP

  const publicBookingIds = (openMatchRows ?? []).map((m: any) => m.booking_id as string)

  const creditTransactions = (takings ? (creditTxRows ?? []) : []).map((t: any) => ({
    created_at: t.created_at,
    amount: t.amount,
    type: t.type,
  }))

  // Which club the dashboard opens on: the same rule as every club page (lib/admin-club.ts).
  const pickable = VENUES.filter(v => (courts ?? []).some((c: any) => c.venue_slug === v.slug)).map(v => v.slug)
  const initialVenue = pickable.length ? await pickAdminClub(pickable, { wanted: searchParams?.venue, managed: managedVenueSlug, home: (profile as any).home_venue_slug }) : undefined

  return (
    <AdminDashboard waitingNow={waitingNow} bookings={withWalkInNames(isOwner ? (bookings ?? []) : (bookings ?? []).map((b: any) => ({ ...b, price_nzd: 0 })))} canSeeMoney={isOwner} level={level} members={members ?? []} courts={courts ?? []} managedVenueSlug={managedVenueSlug} managedCountry={managedCountry} creditTransactions={creditTransactions} reportBookings={takings ? (reportRows ?? []) : []} reportSplits={(splitRows ?? []).map((x: any) => ({ booking_id: x.booking_id, user_id: x.user_id }))} publicBookingIds={publicBookingIds} unpaidShares={unpaidShares} owing={countOwing(owingRows as any)} waitDemand={waitDemand} offers={offers} plans={plans} venueSettings={venueSettings} runningCosts={runningCosts} initialTab={(ADMIN_TABS as readonly string[]).includes(searchParams?.tab ?? '') ? (searchParams!.tab as typeof ADMIN_TABS[number]) : undefined} initialVenue={initialVenue} initialPlan={/^[a-z0-9_-]{1,40}$/i.test(searchParams?.plan ?? '') ? searchParams!.plan : undefined} todayStr={initialVenue ? venueClock(initialVenue, Date.now()).date : localDateStr()} nowMin={initialVenue ? venueClock(initialVenue, Date.now()).minutes : 0} staffName={(profile as any).nickname ?? (profile as any).full_name ?? null} />
  )
}
