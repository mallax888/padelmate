import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { ownerClubs } from '@/lib/owner-clubs'
import { loadSuggestions, moneySign } from '@/lib/insights-server'
import { getVenue, VENUES } from '@/lib/venues'
import { currencyForVenueSlug } from '@/lib/currency'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { isManagerRole, isOwnerRole } from '@/lib/view-mode'
import { pickAdminClub } from '@/lib/admin-club-server'
import { venueClock } from '@/lib/today'
import { ideaWeek } from '@/lib/ideas'
import { clubBasePrice, ideaResults, ideasReady, loadClubIdeas, waitingSuggestions } from '@/lib/ideas-server'
import Suggestions from '@/components/admin/Suggestions'
import ManagerIdeas from '@/components/admin/ManagerIdeas'
import { syncClubs } from '@/lib/clubs-sync'

export const metadata = { title: 'Ideas' }
export const dynamic = 'force-dynamic'

// Ideas: owners see the five starter ideas, what they're trying and the price ideas from their bookings; managers
// see the five starter ideas only (no money) and can suggest one to the owner.
export default async function SuggestionsPage({ searchParams }: { searchParams?: { venue?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const admin = createAdminClient() as any
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/')

  if (!isOwnerRole(caller.role)) {
    const clubs = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => ({ slug: v.slug, name: v.name }))
    if (!clubs.length) redirect('/admin/today')
    const slug = await pickAdminClub(clubs.map(c => c.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
    const today = venueClock(slug, Date.now()).date
    const [ideas, waiting, ready] = await Promise.all([loadClubIdeas(admin, [slug]), waitingSuggestions(admin, slug), ideasReady(admin)])
    return <ManagerIdeas key={slug} clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} sign={moneySign(currencyForVenueSlug(slug))}
      runningKinds={ideas.filter(i => i.starts_on <= today).map(i => i.kind)} waiting={waiting} ready={ready} />
  }

  const { clubs, slug } = await ownerClubs(admin, searchParams?.venue)
  const nowMs = Date.now()
  const [loaded, ideas, waiting, ready, price] = await Promise.all([
    loadSuggestions(admin, slug, nowMs), loadClubIdeas(admin, [slug]), waitingSuggestions(admin, slug), ideasReady(admin), clubBasePrice(admin, slug),
  ])
  const today = venueClock(slug, nowMs).date
  const live = ideas.filter(i => i.starts_on <= today && (i.status === 'kept' || !i.ends_on || today <= i.ends_on))
  const results = await ideaResults(admin, slug, live, today, moneySign(loaded.currency)).catch(() => ({} as Record<string, never>))
  const running = live.filter(i => i.kind !== 'happy_hour') // happy hour shows with the price tests, with its takings
    .map(i => ({ id: i.id, kind: i.kind, settings: i.settings, state: i.status as 'trying' | 'kept', ...ideaWeek(i, today), result: (results as any)[i.id] ?? null }))
  return (
    <Suggestions key={slug} clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} ready={loaded.ready} enough={loaded.enough}
      suggestions={loaded.suggestions} tests={loaded.tests} testsGain={loaded.testsGain} sign={moneySign(loaded.currency)} games={loaded.games}
      starter={{ price, running, runningKinds: live.map(i => i.kind), waiting, ready }} />
  )
}
