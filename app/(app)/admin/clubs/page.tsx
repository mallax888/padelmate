import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { currentMode } from '@/lib/view-mode-server'
import { accessOf, loadLeaderboard } from '@/lib/multi-club-server'
import { rankClubs, totalsByCurrency } from '@/lib/multi-club'
import ClubLeaderboard from '@/components/club/ClubLeaderboard'

export const metadata = { title: 'All clubs' }
export const dynamic = 'force-dynamic'

// All clubs (072, leaderboard A1): this week's money across every club, then each club ranked, the top one marked.
export default async function AllClubsPage() {
  const caller = await loadTeamCaller()
  if (!caller || caller.role !== 'admin' || currentMode(caller.role) !== 'owner' || !caller.reach.venueSlug) redirect('/admin/money')
  const admin = createAdminClient() as any
  const access = await accessOf(admin, caller.id)
  if (!access) redirect('/admin/money')
  const slugs = Array.from(new Set([caller.reach.venueSlug, ...access]))
  const rows = await loadLeaderboard(admin, slugs)
  const { data: pend } = await admin.from('club_requests').select('id, club_name, city').eq('requested_by', caller.id).eq('status', 'pending')
  return <ClubLeaderboard ranked={rankClubs(rows)} totals={totalsByCurrency(rows)} pending={((pend ?? []) as any[]).map(p => ({ id: p.id, name: p.club_name, city: p.city }))} />
}
