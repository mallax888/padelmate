import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import NewLadderForm from '@/components/ladders/NewLadderForm'
import { loadTeamCaller } from '@/lib/team-server'
import { pickAdminClub } from '@/lib/admin-club-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { FLOW_FRAME } from '@/lib/flow-frame'

export const metadata = { title: 'New ladder' }

export default async function NewLadderPage() {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', session!.user.id).single()
  const isStaff = profile?.role === 'staff' || profile?.role === 'admin'
  if (!isStaff) {
    redirect('/ladders')
  }

  const caller = await loadTeamCaller()
  const venueSlug = caller ? await pickAdminClub(VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => v.slug), { managed: caller.reach.venueSlug, home: caller.homeVenueSlug }) ?? null : null

  return (
    <div>
      <div className={`mb-6 ${FLOW_FRAME}`}>
        <h1 className="page-title">New ladder</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Players join, challenge their way up, and climb the ranking</p>
      </div>
      <NewLadderForm organizerId={session!.user.id} venueSlug={venueSlug} />
    </div>
  )
}
