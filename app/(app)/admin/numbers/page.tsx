import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { pickAdminClub } from '@/lib/admin-club-server'
import { covers } from '@/lib/team'
import { VENUES, getVenue } from '@/lib/venues'
import { currencyForVenueSlug } from '@/lib/currency'
import { homePathFor, isManagerRole, moneyLevel } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'
import { NUMBERS_PERIODS, type NumbersPeriod } from '@/lib/numbers'
import { loadNumbers } from '@/lib/numbers-server'
import NumbersBoard from '@/components/admin/NumbersBoard'

export const metadata = { title: 'Numbers' }
export const dynamic = 'force-dynamic'

// The club's numbers: everything for an investor; a manager who sees the money gets them without profit or payback.
export default async function NumbersPage({ searchParams }: { searchParams?: { venue?: string; p?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/')
  const mode = currentMode(caller.role)
  const level = moneyLevel(caller.role, mode, caller.seesMoney)
  if (level === 'none') redirect(homePathFor(mode))
  const admin = createAdminClient() as any
  const { data: courtRows } = await admin.from('courts').select('venue_slug').eq('is_active', true)
  const withCourts = new Set(((courtRows ?? []) as any[]).map(c => c.venue_slug as string))
  const clubs = VENUES.filter(v => withCourts.has(v.slug) && covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => ({ slug: v.slug, name: v.name }))
  if (clubs.length === 0) redirect('/admin/welcome')
  const slug = await pickAdminClub(clubs.map(c => c.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
  const period: NumbersPeriod = NUMBERS_PERIODS.some(p => p.key === searchParams?.p) ? (searchParams!.p as NumbersPeriod) : 'month'
  const { numbers, budgetReady, setupReady } = await loadNumbers(admin, slug, period, Date.now(), level === 'full')
  return <NumbersBoard investor={level === 'full'} n={numbers} clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} currency={currencyForVenueSlug(slug)} budgetReady={budgetReady} setupReady={setupReady} />
}
