import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import MatchScreen from '@/components/findgame/MatchScreen'

export const metadata = { title: 'Your game' }

export default async function FoundGamePage({ params, searchParams }: { params: { id: string }; searchParams?: { paid?: string } }) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) redirect(`/auth/login?next=${encodeURIComponent(`/find-a-game/match/${params.id}`)}`)
  return <MatchScreen matchId={params.id} justPaid={searchParams?.paid === '1'} />
}
