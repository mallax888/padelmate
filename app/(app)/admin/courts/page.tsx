import { redirect } from 'next/navigation'
import CourtsPage from '@/components/admin/CourtsPage'
import { pickAdminClub } from '@/lib/admin-club-server'
import { loadCourtsPage } from '@/lib/courts-page-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { covers } from '@/lib/team'
import { loadTeamCaller } from '@/lib/team-server'
import { VENUES } from '@/lib/venues'
import { isManagerRole, isOwnerRole, seesMoney } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'

export const metadata = { title: 'Courts' }
export const dynamic = 'force-dynamic'

// The investor's Courts page, opened from Club settings. A manager has the same page as Courts & prices in their menu.
export default async function CourtsRoute({ searchParams }: { searchParams?: { venue?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/')
  if (!isOwnerRole(caller.role)) redirect(`/admin/setup${searchParams?.venue ? `?venue=${encodeURIComponent(searchParams.venue)}` : ''}`)
  const admin = createAdminClient() as any
  const inReach = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug }))
  const { data } = await admin.from('courts').select('venue_slug').in('venue_slug', inReach.map(v => v.slug))
  const has = new Set(((data ?? []) as any[]).map(c => c.venue_slug as string))
  const clubs = inReach.filter(v => has.has(v.slug) || v.slug === caller.reach.venueSlug || v.slug === searchParams?.venue).map(v => ({ slug: v.slug, name: v.name })).sort((a, b) => a.name.localeCompare(b.name))
  if (clubs.length === 0) redirect('/admin/setup')
  const slug = await pickAdminClub(clubs.map(c => c.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
  return <CourtsPage clubs={clubs} manager={false} here="/admin/courts" {...await loadCourtsPage(admin, slug, seesMoney(caller.role, currentMode(caller.role)))} />
}
