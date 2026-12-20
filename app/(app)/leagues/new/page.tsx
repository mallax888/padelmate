import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { isManagerRole } from '@/lib/view-mode'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import BackLink from '@/components/ui/BackLink'
import NewLeagueForm from '@/components/leagues/NewLeagueForm'

export const metadata = { title: 'New league' }

// The club team sets up a league once: the night, times, courts, division size and entry fee.
export default async function NewLeaguePage() {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/leagues')
  const clubs = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug }))
  const { data: courts } = clubs.length ? await (createAdminClient() as any).from('courts').select('id, name, venue_slug').in('venue_slug', clubs.map(c => c.slug)).eq('is_active', true).order('name') : { data: [] }
  const home = clubs.find(c => c.slug === caller.homeVenueSlug) ?? clubs[0]
  return (
    <div className="max-w-[620px] mx-auto">
      <div className="mb-4 hidden md:block"><BackLink fallback="/leagues" /></div>
      <h1 className="text-2xl font-semibold">New league</h1>
      <p className="text-sm mt-1 mb-5" style={{ color: 'var(--text-muted)' }}>Set it up once. Pairs enter from their phones; when you start it, every match is fixed and its court booked.</p>
      <NewLeagueForm clubs={clubs.map(c => ({ slug: c.slug, name: c.name }))} courts={(courts ?? []) as any[]} defaultClub={home?.slug ?? ''} today={home ? venueClock(home.slug, Date.now()).date : ''} />
    </div>
  )
}
