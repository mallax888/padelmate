import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import MembershipPanel from '@/components/membership/MembershipPanel'
import { effectivePlans, planOf } from '@/lib/plan-rules'
import { planSavings, type SavingsLine } from '@/lib/plan-savings'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { loadPlanRows, planUntil } from '@/lib/club-plans'
import { getVenue, VENUES } from '@/lib/venues'
import { giftBalances } from '@/lib/gift-cards-server'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Membership' }

export default async function MembershipPage() {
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

  // What another plan would have cost: this member's own bookings at their home club over the last 30 days.
  let savings: SavingsLine | null = null
  if (home) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(home) }).format(new Date())
    const since = new Date(Date.parse(`${today}T12:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10)
    const { data: courts } = await supabase.from('courts').select('id').eq('venue_slug', home)
    const ids = ((courts ?? []) as any[]).map(c => c.id)
    if (ids.length) {
      const { data: rows } = await supabase.from('bookings').select('price_nzd, status, date').eq('user_id', session!.user.id)
        .in('court_id', ids).gte('date', since).lte('date', today)
      const paid = ((rows ?? []) as any[]).filter(b => b.status === 'confirmed').map(b => Number(b.price_nzd))
      savings = planSavings(paid, planOf(plans, (profile as any)?.membership_tier ?? 'casual'), plans)
    }
  }

  // "12 Jan": the last day of the plan they're on, on their club's clock.
  const ends = await planUntil(createAdminClient(), session!.user.id, (profile as any)?.membership_tier)
  const until = ends ? new Intl.DateTimeFormat('en-NZ', { timeZone: timezoneForVenueSlug(home), day: 'numeric', month: 'short' }).format(new Date(ends)) : null

  const giftLines = (await giftBalances(createAdminClient(), session!.user.id)).map(b => ({ ...b, venueName: getVenue(b.venueSlug).name }))

  return (
    <div>
      <MembershipPanel profile={profile!} transactions={transactions ?? []} plans={plans} clubName={clubName} savings={savings} until={until} giftLines={giftLines} />
    </div>
  )
}
