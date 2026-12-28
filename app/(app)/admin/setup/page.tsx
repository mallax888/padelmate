import { redirect } from 'next/navigation'
import { loadHireSettings } from '@/lib/hire-server'
import { loadCoaches } from '@/lib/lessons-server'
import { pickAdminClub } from '@/lib/admin-club-server'
import { createServerClient } from '@/lib/supabase-server'
import { loadTeamCaller } from '@/lib/team-server'
import { VENUES, getVenue } from '@/lib/venues'
import { currencyForVenueSlug } from '@/lib/currency'
import { covers } from '@/lib/team'
import { isManagerRole, isOwnerRole } from '@/lib/view-mode'
import { loadVenueSettings } from '@/lib/venue-settings'
import { loadRegularRules } from '@/lib/regulars'
import ClubSetup, { type SetupClub } from '@/components/admin/ClubSetup'
import ManagerSetup from '@/components/admin/ManagerSetup'
import { createAdminClient } from '@/lib/supabase-admin'
import { effectivePlans } from '@/lib/plan-rules'
import { loadPlanRows, planStats } from '@/lib/club-plans'
import { loadBriefingSettings } from '@/lib/briefing-server'
import { loadRule, rulesAvailable } from '@/lib/cancellation-server'
import { rainRefundOn } from '@/lib/rain-server'
import { NO_COSTS } from '@/lib/running-costs'
import { loadCostsFor } from '@/lib/running-costs-server'
import { loadBudget, loadSetup } from '@/lib/numbers-server'
import { packSettings } from '@/lib/wallet-server'
import { venueClock } from '@/lib/today'
import { headers } from 'next/headers'
import { linkSummary } from '@/lib/club-link'
import { isClubLive, clubStates } from '@/lib/live-clubs'
import { loadClubPlayers } from '@/lib/club-players-server'
import { loadClubAccount } from '@/lib/club-payments'
import { canTakePayments, connectOn } from '@/lib/connect-rules'

export const metadata = { title: 'Club settings' }

export const dynamic = 'force-dynamic'

export default async function SetupPage({ searchParams }: { searchParams?: { venue?: string; stripe?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/')
  const owner = isOwnerRole(caller.role)

  const inReach = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug }))
  const supabase = createServerClient()
  const [{ data: courtRows }, settings] = await Promise.all([
    supabase.from('courts').select('id, name, type, venue_slug, price_per_hour, price_per_hour_peak, is_indoor, is_active').order('name'),
    loadVenueSettings(supabase),
  ])
  // Managers: their part of Club settings (hours, courts and prices, coaches), never payouts or the owner's switches.
  if (!owner) {
    // Closed courts too (players' access only shows open ones), so a manager can reopen them.
    const { data: allRows } = await (createAdminClient() as any).from('courts').select('id, name, venue_slug, is_indoor, is_active, price_per_hour, price_per_hour_peak').in('venue_slug', inReach.map(v => v.slug)).order('name')
    const all = (allRows ?? []) as any[]
    const withCourts = new Set(all.map(c => c.venue_slug as string))
    // Their own club even before it has a court: the manager adds the first one.
    const mine = inReach.filter(v => withCourts.has(v.slug) || v.slug === caller.reach.venueSlug).map(v => ({ slug: v.slug, name: v.name }))
    if (mine.length === 0) redirect('/admin/today')
    const mslug = await pickAdminClub(mine.map(c => c.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
    const admin = createAdminClient()
    return (
      <ManagerSetup clubs={mine} venue={{ slug: mslug, name: getVenue(mslug).name }} hours={settings[mslug]?.hours ?? null} currency={currencyForVenueSlug(mslug)}
        courts={all.filter(c => c.venue_slug === mslug).map(c => ({ id: c.id as string, name: c.name as string, isIndoor: c.is_indoor !== false, isActive: c.is_active !== false, price: Number(c.price_per_hour), peak: c.price_per_hour_peak == null ? null : Number(c.price_per_hour_peak) }))}
        coaches={await loadCoaches(admin, mslug, true)} hire={await loadHireSettings(admin, mslug)} />
    )
  }

  const courtsBy = new Map<string, any[]>()
  for (const c of (courtRows ?? []) as any[]) {
    if (c.is_active === false) continue
    courtsBy.set(c.venue_slug, [...(courtsBy.get(c.venue_slug) ?? []), c])
  }

  const statusOf = (slug: string): SetupClub['status'] => {
    const n = courtsBy.get(slug)?.length ?? 0
    if (n === 0) return 'new'
    return settings[slug] && settings[slug].isOpen === false ? 'ready' : 'live'
  }
  const clubs: SetupClub[] = inReach.map(v => ({ slug: v.slug, name: v.name, region: v.region, status: statusOf(v.slug) }))
    .sort((a, b) => a.name.localeCompare(b.name))
  if (clubs.length === 0) redirect('/admin/today')

  const wanted = searchParams?.venue
  const slug = await pickAdminClub(clubs.map(c => c.slug), { wanted, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })

  const venue = getVenue(slug)
  const courts = (courtsBy.get(slug) ?? []).map(c => ({
    id: c.id as string, name: c.name as string, type: c.type as string,
    pricePerHour: Number(c.price_per_hour) || 0, pricePerHourPeak: c.price_per_hour_peak != null ? Number(c.price_per_hour_peak) : null,
  }))
  const row = settings[slug]
  // This club's rules for weekly regulars; null hides the section until the database change is run.
  const regProbe: any = await (supabase as any).from('regular_settings').select('venue_slug').limit(1)
  const regRules = regProbe.error ? null : ((await loadRegularRules(supabase))[slug] ?? { enabled: true, peakCap: null })

  // This club's membership plans and figures; null (card hidden) until the club plans
  // database change has been run.
  const admin = createAdminClient()
  const planRows = await loadPlanRows(admin, [slug])
  const plans = effectivePlans(planRows, slug)
  const memberships = planRows === null ? null : {
    plans,
    stats: await planStats(admin, slug, plans),
    examplePrice: courts.length ? Math.max(...courts.map(c => c.pricePerHourPeak ?? c.pricePerHour)) : null,
  }

  // This club's booking link, and what it has brought in. The numbers are left out if they cannot be read,
  // the card still works without them.
  let bookingLink: { origin: string; summary: ReturnType<typeof linkSummary> | null } | null = null
  if (await isClubLive(slug)) {
    const host = headers().get('host')
    const origin = process.env.NEXT_PUBLIC_APP_URL || (host ? `https://${host}` : '')
    let summary: ReturnType<typeof linkSummary> | null = null
    try { const { today, players } = await loadClubPlayers(admin, slug); summary = linkSummary(players as any, today) } catch { summary = null }
    bookingLink = { origin, summary }
  }

  // This club's running costs: null before the 042 database change, which the settings card says.
  const costsMap = await loadCostsFor(admin, [slug])

  // Gift cards on or off for this club: null (card hidden) before the 054 database change.
  const giftProbe: any = await (admin as any).from('venue_settings').select('gift_cards_on').eq('venue_slug', slug).maybeSingle()
  const giftCards: boolean | null = giftProbe.error ? null : giftProbe.data?.gift_cards_on !== false

  // Get paid, for its tile: connected, started, or not started. Hidden where card payments to clubs are off.
  let payouts: 'connected' | 'started' | 'none' | null = null
  try {
    if (connectOn()) { const acct = await loadClubAccount(admin, slug); payouts = acct ? (canTakePayments(acct as any) ? 'connected' : 'started') : 'none' }
  } catch { payouts = null }

  // Whether players can find the club (Clubs on PadelTech), and how many asked to hear when it opens: a new club
  // waits on "coming soon" until its owner opens it, which tells them.
  const state = (await clubStates())[slug] ?? 'off'
  const { count: waiting } = state === 'soon'
    ? await (admin as any).from('club_waitlist').select('id', { count: 'exact', head: true }).eq('venue_slug', slug).is('notified_at', null)
    : { count: 0 }

  return (
    <ClubSetup
      payouts={payouts}
      listing={{ state, waiting: waiting ?? 0 }}
      key={slug}
      clubs={clubs}
      venue={{ slug, name: venue.name, address: venue.address.split(',').slice(0, 2).join(','), region: venue.region }}
      listed={venue.courts.map(c => ({ name: c.name, type: c.type, isIndoor: c.isIndoor }))}
      currency={currencyForVenueSlug(slug)}
      hours={row?.hours ?? null}
      isOpen={row ? row.isOpen : courts.length > 0}
      courts={courts}
      regulars={regRules}
      memberships={memberships}
      bookingLink={bookingLink}
      briefing={await loadBriefingSettings(admin, slug)}
      cancellation={(await rulesAvailable(admin)) ? await loadRule(admin, slug) : null}
      rainRefund={await rainRefundOn(admin, slug)}
      runningCosts={costsMap ? (costsMap[slug] ?? NO_COSTS) : null}
      budget={await loadBudget(admin, slug).catch(() => null)}
      setupCost={await loadSetup(admin, slug).then(v => v === undefined ? 'off' as const : v).catch(() => 'off' as const)}
      thisMonth={venueClock(slug, Date.now()).date.slice(0, 7)}
      giftCards={giftCards}
      packs={await packSettings(admin, slug)}
      coaches={await loadCoaches(admin, slug, true)}
      hire={await loadHireSettings(admin, slug)}
      stripeReturn={searchParams?.stripe === 'return' || searchParams?.stripe === 'refresh' ? searchParams.stripe : null}
    />
  )
}
