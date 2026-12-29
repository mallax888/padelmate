import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { rememberedAdminClub } from '@/lib/admin-club-server'
import { accessOf } from '@/lib/multi-club-server'
import { covers } from '@/lib/team'
import { syncClubs } from '@/lib/clubs-sync'
import { KINDS } from '@/lib/ball-boy'
import { myGames, placesFor } from '@/lib/ball-boy-server'
import TellForm from '@/components/ballboy/TellForm'

export const metadata = { title: 'Ball Boy' }
export const dynamic = 'force-dynamic'

export default async function TellPage({ searchParams }: { searchParams?: { kind?: string } }) {
  const kind = KINDS.find(k => k.id === searchParams?.kind)?.id
  if (!kind) redirect('/ball-boy')
  await syncClubs()
  const { data: { session } } = await createServerClient().auth.getSession()
  const admin = createAdminClient() as any, me = session!.user.id, caller = await loadTeamCaller(), team = !!caller && ['staff', 'admin'].includes(caller.role)
  // Someone on a club's team is nearly always telling us about that club: the one they were last looking at first.
  const looking = team ? rememberedAdminClub() : null
  const clubs = team ? [looking && covers(caller!.reach, { kind: 'club', venueSlug: looking }) ? looking : null, caller!.reach.venueSlug, ...((await accessOf(admin, me)) ?? [])].filter((s): s is string => !!s) : []
  const [games, { data: p }] = await Promise.all([myGames(admin, me), admin.from('profiles').select('home_venue_slug').eq('id', me).maybeSingle()])
  const places = await placesFor(admin, p?.home_venue_slug ?? null, games, clubs)
  return <TellForm kind={kind} places={places} games={kind === 'money' ? games : []} team={team} />
}
