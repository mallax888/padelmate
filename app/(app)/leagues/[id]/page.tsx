import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { viewLeague } from '@/lib/leagues-server'
import BackLink from '@/components/ui/BackLink'
import LeagueHub from '@/components/leagues/LeagueHub'

export const metadata = { title: 'League' }
export const dynamic = 'force-dynamic'

export default async function LeaguePage({ params }: { params: { id: string } }) {
  const caller = await loadTeamCaller()
  const r = await viewLeague(createAdminClient() as any, caller!.id, caller, params.id)
  if ('error' in r) {
    if (r.status === 404) notFound()
    return <div className="w-full max-w-[1100px] mx-auto"><div className="mb-4 hidden md:block"><BackLink fallback="/leagues" /></div><p className="text-sm" style={{ color: 'var(--text-muted)' }}>{r.error}</p></div>
  }
  return (
    <div className="w-full max-w-[1100px] mx-auto">
      <div className="mb-4 hidden md:block"><BackLink fallback="/leagues" /></div>
      <LeagueHub view={r.view} />
    </div>
  )
}
