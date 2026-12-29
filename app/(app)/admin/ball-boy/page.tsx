import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { pickAdminClub } from '@/lib/admin-club-server'
import { VENUES, getVenue } from '@/lib/venues'
import { clubList } from '@/lib/ball-boy-server'
import ClubList from '@/components/ballboy/ClubList'

export const metadata = { title: 'Ball Boy' }
export const dynamic = 'force-dynamic'

export default async function ClubBallBoyPage({ searchParams }: { searchParams?: { venue?: string; job?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || !['staff', 'admin'].includes(caller.role)) redirect('/')
  const slug = await pickAdminClub(VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => v.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
  const r = await clubList(createAdminClient() as any, caller, slug)
  if ('error' in r) return <p className="text-[15px] py-6" style={{ color: 'var(--text-muted)' }}>{r.error}</p>
  return <ClubList lines={r.lines} open={searchParams?.job ?? null} club={getVenue(slug).name} base={`/admin/ball-boy?venue=${slug}`} />
}
