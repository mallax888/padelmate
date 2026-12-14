'use client'
// Players (for players): one calm list. Each row is the name, a grey line with their level and games played, and
// their points. Rank by points or by games played. Levels come from games played (lib/levels.ts).
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { getInitials } from '@/lib/utils'
import { LEVELS, levelFor } from '@/lib/levels'
import Sheet from '@/components/ui/Sheet'

const AVATAR = ['#1F5FB5', '#7c4dd6', '#0f9d8a', '#e0773a', '#c2417a', '#3a8f3a', '#b8860b']
const tint = (id: string) => AVATAR[Array.from(id).reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR.length]
const levelVar = (name: string) => `var(--level-${name.toLowerCase()})`
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const

export default function PlayersDirectory({ players, meId = null }: { players: any[]; meId?: string | null }) {
  const [query, setQuery] = useState('')
  const [by, setBy] = useState<'points' | 'games'>('points')
  const [help, setHelp] = useState(false)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return players
      .filter(p => !q || (p.full_name ?? '').toLowerCase().includes(q) || (p.nickname ?? '').toLowerCase().includes(q))
      .sort((a, b) => by === 'games'
        ? (b.games ?? 0) - (a.games ?? 0) || (b.ranking_points ?? 0) - (a.ranking_points ?? 0)
        : (b.ranking_points ?? 0) - (a.ranking_points ?? 0) || (b.games ?? 0) - (a.games ?? 0))
  }, [players, query, by])

  return (
    <div className="w-full max-w-[720px]" data-testid="players-list">
      <div className="relative mb-3">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
          style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-subtle)', pointerEvents: 'none' }}>
          <circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>
        </svg>
        <input type="text" className="input text-sm" style={{ paddingLeft: 34 }} placeholder="Search players..." value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      <div className="flex gap-2 mb-3" role="tablist" aria-label="Rank players by">
        {([['points', 'Points'], ['games', 'Games played']] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={by === k} onClick={() => setBy(k)} data-testid={`rank-${k}`}
            className="rounded-full px-4 text-[13.5px] font-extrabold" style={{ minHeight: 40, ...(by === k ? { background: 'var(--text-primary)', color: 'var(--bg-surface)', border: '1px solid var(--text-primary)' } : { background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' }) }}>
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-[20px] px-4" style={CARD}>
        {shown.map((p, i) => {
          const games = p.games ?? 0, lvl = levelFor(games)
          const name = p.nickname ?? p.full_name?.split(' ')[0] ?? 'Player'
          return (
            <Link key={p.id} href={`/players/${p.id}`} className="flex items-center gap-3 py-3.5" style={{ borderTop: i ? '1px solid var(--border)' : 'none' }} data-testid="player-row">
              <span className="w-[42px] h-[42px] rounded-full flex items-center justify-center text-[13px] font-extrabold shrink-0" style={{ background: tint(p.id), color: '#fff' }}>{getInitials(p.full_name ?? name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{name}{p.id === meId ? ' (you)' : ''}</span>
                <span className="block text-[13px] font-semibold mt-0.5" style={{ color: 'var(--text-muted)' }} data-testid="player-line">
                  {games === 0 ? 'New player' : (
                    <>{lvl && <><span className="inline-block w-2 h-2 rounded-full mr-1.5 align-[1px]" style={{ background: lvl.dot }} /><b style={{ color: levelVar(lvl.name) }}>{lvl.name}</b> · </>}{games} {games === 1 ? 'game' : 'games'}</>
                  )}
                </span>
              </span>
              <span className="text-right shrink-0">
                <span className="block text-[17px] font-black" style={{ color: 'var(--text-primary)' }}>{by === 'games' ? games : (p.ranking_points ?? 0).toLocaleString('en-NZ')}</span>
                <span className="block text-[12px] font-bold" style={{ color: 'var(--text-subtle)' }}>{by === 'games' ? (games === 1 ? 'game' : 'games') : 'pts'}</span>
              </span>
            </Link>
          )
        })}
        {shown.length === 0 && <div className="py-10 text-center text-[14px]" style={{ color: 'var(--text-subtle)' }}>{players.length === 0 ? 'No players yet' : 'No players match your search'}</div>}
      </div>
      <button type="button" onClick={() => setHelp(true)} className="text-[13.5px] font-extrabold mt-3 ml-1 min-h-[40px]" style={{ color: 'var(--label-blue)' }} data-testid="levels-help">How levels work ›</button>

      {help && (
        <Sheet label="Levels" title="How levels work" action="Got it" onAction={() => setHelp(false)} onClose={() => setHelp(false)} testId="levels-sheet">
          <p className="text-[14px] mt-3" style={{ color: 'var(--text-muted)' }}>Every game you play counts, at any club. Points come from results; levels come from turning up.</p>
          <div className="flex flex-col gap-2 mt-3">
            {LEVELS.map(l => (
              <div key={l.name} className="flex items-center justify-between rounded-[14px] px-3.5 py-3" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
                <span className="font-extrabold" style={{ color: levelVar(l.name) }}><span className="inline-block w-2.5 h-2.5 rounded-full mr-2" style={{ background: l.dot }} />{l.name}</span>
                <span className="text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>{l.from} games</span>
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}
