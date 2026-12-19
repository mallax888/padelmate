import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { currentMode } from '@/lib/view-mode-server'
import { getVenue } from '@/lib/venues'
import { accessOf } from '@/lib/multi-club-server'
import AddClub from '@/components/club/AddClub'

export const metadata = { title: 'Add a club' }
export const dynamic = 'force-dynamic'

// Add another club (072, B2): name, address, courts, and start from one of your clubs' set-up.
export default async function AddClubPage() {
  const caller = await loadTeamCaller()
  if (!caller || caller.role !== 'admin' || currentMode(caller.role) !== 'owner' || !caller.reach.venueSlug) redirect('/admin/money')
  const access = await accessOf(createAdminClient() as any, caller.id)
  const slugs = Array.from(new Set([caller.reach.venueSlug, ...(access ?? [])]))
  return <AddClub ready={!!access} clubs={slugs.map(s => ({ slug: s, name: getVenue(s).name }))} current={caller.reach.venueSlug} />
}
