'use client'
import { TrophyIcon } from '@/components/ui/Icons'
import { useState } from 'react'
import Link from 'next/link'
import { useAnnouncer, useLive, canSpeak, type ReadOuts } from '@/components/live/live-client'
import type { LiveState } from '@/lib/americano-live-server'
import type { LRow } from '@/lib/americano-live'
import ShowOnScreen from '@/components/live/ShowOnScreen'
import BackLink from '@/components/ui/BackLink'

const initials = (n: string) => n.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase()
const pair = (n: [string, string]) => `${n[0].split(' ')[0]} & ${n[1].split(' ')[0]}`

function Move({ m, tv }: { m: number; tv?: boolean }) {
  if (!m) return <span className="w-7" />
  return <span className={`w-7 text-right font-extrabold ${tv ? 'text-[14px]' : 'text-[11px]'}`} style={{ color: m > 0 ? '#22b06c' : '#e5484d' }} aria-label={m > 0 ? `up ${m}` : `down ${-m}`}>{m > 0 ? '▲' : '▼'}{Math.abs(m)}</span>
}

const MEDAL = ['#f5c542', '#c9d3e0', '#e0965a']
function Row({ r, me, tv, leader }: { r: LRow; me: boolean; tv?: boolean; leader?: number }) {
  if (!tv) {
    // L2 · a card per player: gold, silver and bronze for the top three, how far behind first, your card in lime.
    const medal = r.rank <= 3 ? MEDAL[r.rank - 1] : null
    const gap = leader != null && r.points < leader ? `${r.points - leader} to 1st` : r.rank === 1 ? 'Leading' : 'Level with 1st'
    return (
      <div className="flex items-center gap-3 rounded-2xl px-3 py-2.5" data-testid="live-row"
        style={{ background: 'var(--bg-surface)', border: me ? '1.5px solid var(--lime)' : '1px solid var(--border)', boxShadow: me ? '0 0 0 3px color-mix(in srgb, var(--lime) 18%, transparent)' : undefined }}>
        <span className="grid place-items-center rounded-full font-black text-[13px] shrink-0" style={{ width: 32, height: 32, background: medal ?? 'var(--bg-raised)', color: medal ? '#0b1220' : 'var(--text-muted)' }}>{r.rank}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{r.name}{me ? ' (you)' : ''}<Move m={r.move} /></div>
          <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{gap} · {r.won} {r.won === 1 ? 'win' : 'wins'}</div>
        </div>
        <span className="text-[21px] font-black tabular-nums" style={{ color: 'var(--text-primary)' }}>{r.points}</span>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-2.5 py-2 text-[21px]" data-testid="live-row" style={{ borderBottom: '1px solid #ffffff1c' }}>
      <span className="w-8 font-black" style={{ color: r.rank === 1 ? 'var(--lime)' : '#fff' }}>{r.rank}</span>
      <span className="grid place-items-center rounded-full font-extrabold shrink-0 w-10 h-10 text-[13px]" style={{ background: '#ffffff22' }}>{initials(r.name)}</span>
      <span className="truncate font-semibold">{r.name}</span>
      <Move m={r.move} tv />
      <span className="ml-auto font-black tabular-nums text-[26px]">{r.points}</span>
    </div>
  )
}

function CourtCard({ c, tv, link }: { c: LiveState['courts'][number]; tv?: boolean; link?: string | null }) {
  const lead = c.score.a === c.score.b ? 0 : c.score.a > c.score.b ? 1 : 2
  const body = (
    <div className="rounded-2xl px-3.5 py-3" data-testid="live-court" style={tv ? { background: '#ffffff12', border: '1px solid #ffffff22' } : { background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
      <div className={`font-extrabold ${tv ? 'text-[13px]' : 'text-[11px]'}`} style={{ letterSpacing: '0.12em', opacity: 0.75 }}>{c.court.toUpperCase()} · {c.done ? 'FINAL' : c.started ? 'LIVE' : 'STARTING'}</div>
      {([[c.t1, c.score.a, 1], [c.t2, c.score.b, 2]] as const).map(([n, pts, k]) => (
        <div key={k} className={`flex justify-between items-center ${tv ? 'text-[19px]' : 'text-[15px]'} font-bold mt-1`}>
          <span className="truncate">{pair(n as [string, string])}</span>
          <span className={`font-black tabular-nums ${tv ? 'text-[34px]' : 'text-[22px]'}`} style={{ color: lead === k ? (tv ? 'var(--lime)' : 'var(--brand-primary-text)') : undefined }}>{pts}</span>
        </div>
      ))}
      {link && !c.done && !tv && <div className="text-[12.5px] font-bold mt-1.5" style={{ color: 'var(--brand-primary-text)' }}>Score this court ›</div>}
    </div>
  )
  return link && !c.done ? <Link href={link} data-testid="live-court-link">{body}</Link> : body
}

function ReadOutsButton({ a }: { a: ReturnType<typeof useAnnouncer> }) {
  if (!canSpeak()) return null
  return (
    <button type="button" onClick={a.on ? a.stop : a.start} data-testid="readouts-toggle" aria-pressed={a.on} aria-label={a.on ? 'Stop reading out' : 'Read out on this device'} title={a.on ? 'Read-outs on' : 'Read out on this device'}
      className="grid place-items-center rounded-full text-[17px] shrink-0" style={{ width: 38, height: 38, background: a.on ? 'var(--lime)' : 'var(--bg-raised)', border: '1px solid var(--border)' }}>{a.on ? '🔊' : '🔈'}</button>
  )
}
function ReadOutsBar({ a }: { a: ReturnType<typeof useAnnouncer> }) {
  if (!a.on) return null
  const opt = (k: keyof ReadOuts, label: string) => (
    <label className="flex items-center gap-1.5 text-[12.5px] font-bold"><input type="checkbox" checked={a.what[k]} onChange={e => a.save({ ...a.what, [k]: e.target.checked })} className="w-4 h-4" data-testid={`readout-${k}`} />{label}</label>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl px-3 py-2.5" data-testid="readouts" style={{ background: 'color-mix(in srgb, var(--lime) 12%, var(--bg-surface))', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
      <span className="text-[12.5px] font-extrabold">🔊 Reading out:</span>{opt('results', 'Results')}{opt('next', 'Next round')}{opt('points', 'Every point')}
    </div>
  )
}

export default function LiveBoard({ tournamentId, tv = false }: { tournamentId: string; tv?: boolean }) {
  const { state, error } = useLive(tournamentId, tv ? 3000 : 4000)
  const a = useAnnouncer(state, tv ? 'pt-readouts-tv' : 'pt-readouts')
  const [tab, setTab] = useState<'board' | 'courts' | 'rounds'>('board')
  if (!state) return <div className="text-center py-16 text-sm" style={{ color: tv ? '#fff' : 'var(--text-muted)' }}>{error ? 'Could not load the tournament.' : 'Loading…'}</div>

  const pill = state.status === 'completed' ? 'FINISHED' : state.round > 0 ? `ROUND ${state.round} OF ${state.totalRounds}` : 'NOT STARTED'
  const mine = new Set(state.mine)
  const scoreLink = (c: LiveState['courts'][number]) => (state.manage || c.ids.some(i => mine.has(i)) ? `/tournaments/${state.id}/score/${c.matchId}` : null)

  if (tv) return (
    <div className="min-h-screen p-[3vw] text-white" data-testid="live-tv" style={{ background: 'radial-gradient(120% 140% at 50% 0%, #1d3f8d, #0c1736 70%)' }}>
      <BackLink fallback={`/tournaments/${state.id}`} className="mb-[1vw] inline-block" style={{ color: '#ffffffcc', fontSize: 'clamp(13px,1.2vw,18px)' }} />
      <div className="flex justify-between items-center gap-4 mb-[2vw]">
        <div><div className="text-[clamp(22px,2.6vw,40px)] font-black">{state.name}</div><div className="text-[clamp(13px,1.2vw,18px)] opacity-80">{state.club}</div></div>
        <span className="rounded-full px-4 py-2 text-[clamp(12px,1.1vw,16px)] font-extrabold" style={{ background: state.status === 'completed' ? '#ffffff22' : '#e5484d', letterSpacing: '0.08em' }} data-testid="live-pill">{state.status === 'in_progress' ? '● ' : ''}{pill}</span>
      </div>
      <div className="grid gap-[2.5vw]" style={{ gridTemplateColumns: 'minmax(0,1.15fr) minmax(0,1fr)' }}>
        <div>{state.rows.slice(0, 12).map(r => <Row key={r.id} r={r} me={false} tv />)}</div>
        <div className="flex flex-col gap-3">
          {state.courts.map(c => <CourtCard key={c.matchId} c={c} tv />)}
          {state.sitting.length > 0 && <div className="rounded-2xl px-4 py-3 font-bold text-[17px]" style={{ background: 'var(--lime)', color: '#0b1220' }}>Sitting out: {state.sitting.join(', ')}</div>}
          {state.status === 'completed' && state.rows[0] && <div className="rounded-2xl px-4 py-4 text-[24px] font-black text-center" style={{ background: 'var(--lime)', color: '#0b1220' }} data-testid="live-winner"><span className="inline-flex items-center gap-2"><TrophyIcon size={24} />{state.rows[0].name} wins!</span></div>}

        </div>
      </div>
    </div>
  )

  const leader = state.rows[0]?.points
  return (
    <div className="max-w-[560px] mx-auto flex flex-col gap-3" data-testid="live-board">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0"><div className="text-[19px] font-black truncate" style={{ color: 'var(--text-primary)' }}>{state.name}</div><div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{state.round > 0 && state.status !== 'completed' ? `Round ${state.round} of ${state.totalRounds} · ` : ''}{state.club}</div></div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ReadOutsButton a={a} />
          {state.manage && <ShowOnScreen tournamentId={state.id} icon />}
          <span className="text-[10.5px] font-extrabold rounded-full px-2.5 py-1 shrink-0" data-testid="live-pill" style={{ background: state.status === 'in_progress' ? '#e5484d' : 'var(--bg-raised)', color: state.status === 'in_progress' ? '#fff' : 'var(--text-muted)', letterSpacing: '0.08em' }}>{state.status === 'in_progress' ? '● LIVE' : state.status === 'completed' ? 'FINISHED' : 'SOON'}</span>
        </div>
      </div>
      <ReadOutsBar a={a} />
      <div className="flex gap-1 rounded-full p-1" style={{ background: 'var(--bg-raised)' }} role="tablist">
        {([['board', 'Leaderboard'], ['courts', 'Courts'], ['rounds', 'Rounds']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`tab-${k}`} className="flex-1 rounded-full text-[13px] font-bold"
            style={{ minHeight: 34, background: tab === k ? 'var(--bg-surface)' : 'transparent', color: tab === k ? 'var(--text-primary)' : 'var(--text-muted)' }}>{l}</button>
        ))}
      </div>
      {tab === 'board' && (
        <div className="flex flex-col gap-2">
          {state.rows.length ? state.rows.map(r => <Row key={r.id} r={r} me={mine.has(r.id)} leader={leader} />) : <div className="p-4 text-sm rounded-2xl" style={{ color: 'var(--text-muted)', background: 'var(--bg-surface)' }}>No players yet.</div>}
        </div>
      )}
      {tab === 'courts' && (
        <div className="flex flex-col gap-2" style={{ color: 'var(--text-primary)' }}>
          {state.courts.length ? state.courts.map(c => <CourtCard key={c.matchId} c={c} link={scoreLink(c)} />) : <div className="text-sm p-3" style={{ color: 'var(--text-muted)' }}>No round is being played right now.</div>}
          {state.sitting.length > 0 && <div className="text-[13px] px-1" style={{ color: 'var(--text-muted)' }}>Sitting out: {state.sitting.join(', ')}</div>}
        </div>
      )}
      {tab === 'rounds' && (
        <div className="flex flex-col gap-2" style={{ color: 'var(--text-primary)' }}>
          {state.rounds.map(r => (
            <div key={r.round} className="rounded-2xl p-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <div className="text-[11px] font-extrabold mb-1" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>ROUND {r.round}</div>
              {r.matches.map((m, i) => <div key={i} className="flex justify-between text-[13.5px] py-0.5"><span className="truncate">{m.court}: {pair(m.t1)} vs {pair(m.t2)}</span><span className="font-bold tabular-nums shrink-0 ml-2">{m.a ?? '–'} – {m.b ?? '–'}</span></div>)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
