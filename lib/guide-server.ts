// Who is reading "How do I…?", and which club its buttons open.
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { pickAdminClub } from '@/lib/admin-club-server'
import { isManagerRole, isOwnerRole } from '@/lib/view-mode'
import { createAdminClient } from '@/lib/supabase-admin'
import { jobsFor, type Job, type Who } from '@/lib/guide'

export async function loadGuide(wanted?: string): Promise<{ jobs: Job[]; who: Who; slug: string; query: string } | null> {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) return null
  const clubs = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => v.slug)
  if (!clubs.length) return null
  const slug = await pickAdminClub(clubs, { wanted, managed: caller.reach.venueSlug, home: caller.homeVenueSlug })
  const who: Who = isOwnerRole(caller.role) ? 'investor' : 'manager'
  // A manager only gets the money answers when the money is switched on for them.
  const money = who === 'investor' || !!(await (createAdminClient() as any).from('profiles').select('sees_money').eq('id', caller.id).maybeSingle()).data?.sees_money
  return { jobs: jobsFor(who, money), who, slug, query: wanted === slug ? `?venue=${encodeURIComponent(slug)}` : '' }
}
