import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { loadVenueSettings } from '@/lib/venue-settings'
import { loadStartFacts, ownerSetupClub } from '@/lib/owner-start-server'
import { modeForRunBy } from '@/lib/owner-start'
import { homePathFor } from '@/lib/view-mode'
import { getVenue } from '@/lib/venues'
import OwnerWelcome from '@/components/admin/OwnerWelcome'

export const metadata = { title: 'Set up your club' }
export const dynamic = 'force-dynamic'

// The owner's set-up: who runs the club, invite your manager, connect your bank. Owners only.
export default async function WelcomePage({ searchParams }: { searchParams?: { venue?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || caller.role !== 'admin') redirect('/')
  const { slug } = await ownerSetupClub(caller, searchParams?.venue)
  if (!slug) redirect('/admin/today')
  const admin = createAdminClient() as any
  const facts = await loadStartFacts(admin, slug, await loadVenueSettings(admin))
  return (
    <OwnerWelcome venue={{ slug, name: getVenue(slug).name }} initialRunBy={facts.runBy} bankOn={facts.bankOn} bankDone={facts.bankDone}
      managerDone={facts.managers > 0 || facts.invites > 0}
      homeFor={{ me: homePathFor(modeForRunBy('me')), manager: homePathFor(modeForRunBy('manager')), both: homePathFor(modeForRunBy('both')) }} />
  )
}
