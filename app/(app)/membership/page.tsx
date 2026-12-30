import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import MembershipPanel from '@/components/membership/MembershipPanel'
import { effectivePlans, planOf } from '@/lib/plan-rules'
import { daysUntil, longDay } from '@/lib/plan-renewal'
import { loadPlanMonth, loadRenewal } from '@/lib/plan-renewal-server'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { loadPlanRows, planUntil } from '@/lib/club-plans'
import { getVenue, VENUES } from '@/lib/venues'
import { giftBalances } from '@/lib/gift-cards-server'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Membership' }

export default async function MembershipPage({ searchParams }: { searchParams?: { payment?: string; renewed?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/membership')
  const { data: { session } } = await supabase.auth.getSession()

  const { data: profile } = await createAdminClient()
    .from('profiles')
    .select('*')
    .eq('id', session!.user.id)
    .single()

  const { data: transactions } = await supabase
    .from('credit_transactions')
    .select('*')
    .eq('user_id', session!.user.id)
    .order('created_at', { ascending: false })
    .limit(10)

  // The plans this member's home club offers (the standard three until the club
  // changes them).
  const home: string | null = (profile as any)?.home_venue_slug ?? null
  const plans = effectivePlans(home ? await loadPlanRows(supabase as any, [home]) : null, home)
  const clubName = home && VENUES.some(v => v.slug === home) ? getVenue(home).name : null

  // Their last 30 days at their home club, what the plan saved, and whether another would have cost less.
  const nowMs = Date.now(), tier = (profile as any)?.membership_tier ?? 'casual', tz = timezoneForVenueSlug(home), admin = createAdminClient()
  const [savings, ends, renewal] = await Promise.all([
    loadPlanMonth(supabase as any, session!.user.id, home, planOf(plans, tier), plans, nowMs),
    planUntil(admin, session!.user.id, tier),
    loadRenewal(admin as any, { userId: session!.user.id, tier, home }, nowMs), // null unless it's about to end, or just has
  ])
  const until = ends ? longDay(Date.parse(ends), tz) : null

  // Back from paying to renew: `renewed` is when the old month ended. Until the new date is on record, the page waits for it.
  const was = Number(searchParams?.renewed), back = searchParams?.payment === 'success' && Number.isFinite(was) && was > 0 && was < nowMs + 400 * 86400000
  const renewed = !back ? null : ends && Date.parse(ends) > was + 60_000 ? { kept: daysUntil(was, nowMs, tz) } : 'waiting' as const

  const giftLines = (await giftBalances(createAdminClient(), session!.user.id)).map(b => ({ ...b, venueName: getVenue(b.venueSlug).name }))

  return (
    <div>
      <MembershipPanel profile={profile!} transactions={transactions ?? []} plans={plans} clubName={clubName} savings={savings} until={until} renewal={renewal} renewed={renewed} giftLines={giftLines} />
    </div>
  )
}
