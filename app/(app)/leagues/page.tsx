import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { isManagerRole } from '@/lib/view-mode'
import { listLeagues } from '@/lib/leagues-server'
import { CompeteEmpty, CompeteHead, CompeteLabel, NextCard, RowCard, short } from '@/components/compete/Compete'

export const metadata = { title: 'Leagues' }
export const dynamic = 'force-dynamic'

// Leagues at the clubs: sign up with a partner, then the fixtures, courts and table take care of themselves.
export default async function LeaguesPage() {
  const caller = await loadTeamCaller()
  const staff = isManagerRole(caller?.role)
  const r = await listLeagues(createAdminClient() as any, caller!.id)
  const all = r.ok ? r.leagues : []
  // The soonest one still taking pairs is the big card (one you're already in isn't something to enter).
  const signup = all.filter(l => l.status === 'signup').sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  const first = signup.find(l => !l.mine) ?? signup[0]
  const pairs = (n: number) => `${n} ${n === 1 ? 'pair' : 'pairs'} in`
  const tile = (l: (typeof all)[number]) => ({ top: 'Every', big: <span style={{ fontSize: 15 }}>{l.day}</span> })
  const row = (l: (typeof all)[number]) => (
    <RowCard key={l.id} href={`/leagues/${l.id}`} testId="league-row" tile={tile(l)} faded={l.status === 'finished'} title={l.name} line={`${l.club} · ${l.when}`}
      status={l.mine ? 'You’re in' : l.status === 'signup' ? 'Sign-ups open' : l.status === 'running' ? 'On now' : 'Finished'} tone={l.status === 'finished' ? 'off' : 'good'} right={pairs(l.pairs)} />
  )
  const groups = [
    { key: 'signup', label: 'After that', rows: signup.filter(l => l.id !== first?.id) },
    { key: 'running', label: 'On now', rows: all.filter(l => l.status === 'running') },
    { key: 'finished', label: 'Finished', rows: all.filter(l => l.status === 'finished') },
  ]
  return (
    <div>
      <CompeteHead at="/leagues" action={staff ? { href: '/leagues/new', label: '+ New', testId: 'new-league' } : undefined} />
      {'error' in r && <p className="text-sm rounded-2xl px-4 py-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }} data-testid="leagues-off">{r.error}</p>}
      {r.ok && all.length === 0 && (staff
        ? <CompeteEmpty icon="medal" title="No leagues yet" testId="leagues-empty">Set one up once: pick the night and the courts. Pairs enter from their phones, and every match is fixed and booked for you.</CompeteEmpty>
        : <CompeteEmpty icon="medal" title="No leagues yet" testId="leagues-empty" action={{ href: '/find-a-game', label: 'Find a game' }}>When your club starts one, it shows here and you can enter with a partner. Until then, join an open game.</CompeteEmpty>)}
      <div className="space-y-6">
        {first && <NextCard href={`/leagues/${first.id}`} testId="league-row" kicker={first.mine ? 'You’re in' : 'Sign-ups open'} tile={tile(first)} title={first.name} line={`${first.when} · ${first.club}`} count={pairs(first.pairs)} cta={first.mine ? 'See your league' : `Enter · ${first.entry ? `${short(first.entry)} a pair` : 'free'}`} />}
        {groups.filter(g => g.rows.length).map(g => (
          <section key={g.key}>
            <CompeteLabel>{g.label}</CompeteLabel>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">{g.rows.map(row)}</div>
          </section>
        ))}
      </div>
    </div>
  )
}
