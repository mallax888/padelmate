import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { clubList } from '@/lib/ball-boy-server'
import ClubList from '@/components/ballboy/ClubList'

export const metadata = { title: 'Ball Boy' }
export const dynamic = 'force-dynamic'

// What clubs have asked PadelTech, from every club, in one list.
export default async function PlatformBallBoyPage({ searchParams }: { searchParams?: { job?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller) redirect('/club/login')
  if (!isPlatformAdmin(caller)) redirect('/')
  const r = await clubList(createAdminClient() as any, caller, null)
  if ('error' in r) return <p className="text-[15px] py-6" style={{ color: 'var(--text-muted)' }}>{r.error}</p>
  return <ClubList lines={r.lines} open={searchParams?.job ?? null} club="From every club" base="/platform/ball-boy" />
}
