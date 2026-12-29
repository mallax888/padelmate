import { CompeteEmpty, CompeteHead, CompeteLabel, NextCard, RowCard } from '@/components/compete/Compete'
import { createServerClient } from '@/lib/supabase-server'

export const metadata = { title: 'Ladders' }

export default async function LaddersPage() {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  const me = session!.user.id
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', me).single()
  const isStaff = profile?.role === 'staff' || profile?.role === 'admin'

  const { data } = await supabase.from('ladders').select('*, ladder_entries(player_id, position)').order('created_at', { ascending: false })
  const all = (data ?? []) as any[]
  const spot = (l: any): number | null => ((l.ladder_entries ?? []) as any[]).find(e => e.player_id === me)?.position ?? null
  const size = (l: any) => (l.ladder_entries ?? []).length
  const players = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`
  const active = all.filter(l => l.status !== 'archived'), old = all.filter(l => l.status === 'archived')
  const first = active.find(l => spot(l) !== null) ?? active[0] // the ladder you're on, if you're on one
  const rest = active.filter(l => l.id !== first?.id)
  const rule = (l: any) => `Challenge anyone up to ${l.max_challenge_gap} ${l.max_challenge_gap === 1 ? 'spot' : 'spots'} above you`
  const row = (l: any) => <RowCard key={l.id} href={`/ladders/${l.id}`} testId="ladder-list-row" tile={{ top: 'Players', big: size(l) }} faded={l.status === 'archived'} title={l.name} line={rule(l)}
    status={l.status === 'archived' ? 'Archived' : spot(l) ? `You’re #${spot(l)}` : undefined} tone={l.status === 'archived' ? 'off' : 'good'} />

  return (
    <div>
      <CompeteHead at="/ladders" action={isStaff ? { href: '/ladders/new', label: '+ New', testId: 'new-ladder' } : undefined} />
      {all.length === 0 && (isStaff
        ? <CompeteEmpty icon="ladder" title="No ladders yet" testId="empty-ladders-staff">Players challenge the person above them and climb. Scores update the ladder on their own.</CompeteEmpty>
        : <CompeteEmpty icon="ladder" title="No ladders yet" testId="empty-ladders" action={{ href: '/find-a-game', label: 'Find a game' }}>When your club starts one, it shows here. Beat the players above you to climb it. Until then, join an open game.</CompeteEmpty>)}
      <div className="space-y-6">
        {first && <NextCard href={`/ladders/${first.id}`} testId="ladder-list-row" kicker={spot(first) ? 'Your ladder' : 'On now'} tile={spot(first) ? { top: 'You’re', big: `#${spot(first)}` } : { top: 'Players', big: size(first) }} title={first.name} line={rule(first)}
          count={spot(first) ? players(size(first)) : undefined} cta={spot(first) && spot(first)! > 1 ? 'Challenge someone' : 'See the ladder'} />}
        {rest.length > 0 && <section><CompeteLabel>More ladders</CompeteLabel><div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">{rest.map(row)}</div></section>}
        {old.length > 0 && <section><CompeteLabel>Finished</CompeteLabel><div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">{old.map(row)}</div></section>}
      </div>
    </div>
  )
}
