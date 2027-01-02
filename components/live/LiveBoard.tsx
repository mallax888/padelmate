'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useAnnouncer, useLive, canSpeak, type ReadOuts } from '@/components/live/live-client'
import type { LiveState } from '@/lib/americano-live-server'
import type { LRow } from '@/lib/americano-live'
import ShowOnScreen from '@/components/live/ShowOnScreen'

const pair = (n: [string, string]) => `${n[0].split(' ')[0]} & ${n[1].split(' ')[0]}`

function Move({ m }: { m: number }) {
  if (!m) return <span className="w-7" />
  return <span className="w-7 text-right font-extrabold text-[11px]" style={{ color: m > 0 ? '#22b06c' : '#e5484d' }} aria-label={m > 0 ? `up ${m}` : `down ${-m}`}>{m > 0 ? '▲' : '▼'}{Math.abs(m)}</span>
}

const MEDAL = ['#f5d033', '#c9d3e0', '#e0965a']
function Row({ r, me, leader }: { r: LRow; me: boolean; leader?: number }) {
  // L2 · a card per player: gold, silver and bronze for the top three, how far behind first, your card in lime.
  const medal = r.rank <= 3 ? MEDAL[r.rank - 1] : null
  const gap = leader != null && r.points < leader ? `${leader - r.points} behind the leader` : r.rank === 1 ? 'Leading' : 'Level with 1st'
  return (
    <div className="flex items-center gap-3 rounded-2xl px-3 py-2.5" data-testid="live-row"
      style={{ background: 'var(--bg-surface)', border: me ? '1.5px solid var(--lime)' : '1px solid var(--border)', boxShadow: me ? '0 0 0 3px color-mix(in srgb, var(--lime) 18%, transparent)' : undefined }}>
      <span className="grid place-items-center rounded-full font-black text-[13px] shrink-0" style={{ width: 32, height: 32, background: medal ?? 'var(--bg-raised)', color: medal ? '#0b1220' : 'var(--text-muted)' }}>{r.rank}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{r.name}{me ? ' (you)' : ''}<Move m={r.move} /></div>
        <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{gap} · {r.won || 'no'} {r.won === 1 ? 'win' : 'wins'}{r.won ? '' : ' yet'}</div>
      </div>
      <span className="text-[21px] font-black tabular-nums" style={{ color: 'var(--text-primary)' }}>{r.points}</span>
    </div>
  )
}

function CourtCard({ c, link }: { c: LiveState['courts'][number]; link?: string | null }) {
  const lead = c.score.a === c.score.b ? 0 : c.score.a > c.score.b ? 1 : 2
  const body = (
    <div className="rounded-2xl px-3.5 py-3" data-testid="live-court" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
      <div className="font-extrabold text-[12.5px]" style={{ opacity: 0.75 }}>{c.court} · {c.done ? 'Final' : c.started ? 'Live' : 'Starting'}</div>
      {([[c.t1, c.score.a, 1], [c.t2, c.score.b, 2]] as const).map(([n, pts, k]) => (
        <div key={k} className="flex justify-between items-center text-[15px] font-bold mt-1">
          <span className="truncate">{pair(n as [string, string])}</span>
          <span className="font-black tabular-nums text-[22px]" style={{ color: lead === k ? 'var(--brand-primary-text)' : undefined }}>{pts}</span>
        </div>
      ))}
      {link && !c.done && <div className="text-[12.5px] font-bold mt-1.5" style={{ color: 'var(--brand-primary-text)' }}>Score this court ›</div>}
    </div>
  )
  return link && !c.done ? <Link href={link} data-testid="live-court-link">{body}</Link> : body
}

// On a phone, the court you're playing on right now sits on top with its score, your pair first.
function YourCourt({ c, mine, link }: { c: LiveState['courts'][number]; mine: Set<string>; link: string | null }) {
  const us = c.ids.slice(0, 2).some(i => mine.has(i)), sides = [[c.t1, c.score.a], [c.t2, c.score.b]] as [[string, string], number][]
  if (!us) sides.reverse()
  const top = Math.max(c.score.a, c.score.b), level = c.score.a === c.score.b
  return (
    <div className="lg:hidden rounded-[18px] px-3.5 pt-3 pb-3.5" data-testid="your-court" style={{ background: 'var(--bg-surface)', border: '1.5px solid var(--brand-primary)', color: 'var(--text-primary)' }}>
      <div className="flex justify-between text-[12px] font-extrabold"><span style={{ color: 'var(--brand-primary-text)' }}>Your court</span><span style={{ color: 'var(--text-muted)' }}>{c.court} · {c.done ? 'Final score' : `Round ${c.round}`}</span></div>
      {sides.map(([n, pts], k) => (
        <div key={k} className="flex justify-between items-center text-[15px] font-bold mt-1">
          <span className="truncate">{pair(n)}</span>
          <span className="font-black tabular-nums text-[22px]" style={{ color: !level && pts === top ? 'var(--brand-primary-text)' : undefined }}>{pts}</span>
        </div>
      ))}
      {link && !c.done && <Link href={link} className="btn-main btn-main-lime mt-2.5" style={{ minHeight: 44, borderRadius: 14 }} data-testid="your-court-score">Keep score</Link>}
    </div>
  )
}

function SpeakerIcon({ on, size = 18 }: { on: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" />{on && <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
    </svg>
  )
}
function ReadOutsButton({ a }: { a: ReturnType<typeof useAnnouncer> }) {
  if (!canSpeak()) return null
  return (
    <button type="button" onClick={a.on ? a.stop : a.start} data-testid="readouts-toggle" aria-pressed={a.on} aria-label={a.on ? 'Stop reading out' : 'Read out on this device'} title={a.on ? 'Read-outs on' : 'Read out on this device'}
      className="grid place-items-center rounded-full shrink-0" style={{ width: 38, height: 38, background: a.on ? 'var(--lime)' : 'var(--bg-raised)', color: a.on ? '#0b1220' : 'var(--text-primary)', border: '1px solid var(--border)' }}><SpeakerIcon on={a.on} /></button>
  )
}
function ReadOutsBar({ a }: { a: ReturnType<typeof useAnnouncer> }) {
  if (!a.on) return null
  const opt = (k: keyof ReadOuts, label: string) => (
    <label className="flex items-center gap-1.5 text-[12.5px] font-bold"><input type="checkbox" checked={a.what[k]} onChange={e => a.save({ ...a.what, [k]: e.target.checked })} className="w-4 h-4" data-testid={`readout-${k}`} />{label}</label>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl px-3 py-2.5" data-testid="readouts" style={{ background: 'color-mix(in srgb, var(--lime) 12%, var(--bg-surface))', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
      <span className="text-[12.5px] font-extrabold inline-flex items-center gap-1.5"><SpeakerIcon on size={15} />Reading out:</span>{opt('results', 'Results')}{opt('next', 'Next round')}{opt('points', 'Every point')}
    </div>
  )
}

export default function LiveBoard({ tournamentId }: { tournamentId: string }) {
  const { state, error } = useLive(tournamentId, 4000)
  const a = useAnnouncer(state, 'pt-readouts')
  const [tab, setTab] = useState<'board' | 'courts' | 'rounds'>('board')
  if (!state) return <div className="text-center py-16 text-sm" style={{ color: 'var(--text-muted)' }}>{error ? 'Could not load the tournament.' : 'Loading…'}</div>

  const mine = new Set(state.mine)
  const scoreLink = (c: LiveState['courts'][number]) => (state.manage || c.ids.some(i => mine.has(i)) ? `/tournaments/${state.id}/score/${c.matchId}` : null)

  const leader = state.rows[0]?.points
  const yours = state.status === 'in_progress' ? state.courts.find(c => c.ids.some(i => mine.has(i))) : undefined
  return (
    <div className="max-w-[560px] lg:max-w-none mx-auto flex flex-col gap-3" data-testid="live-board">
      {/* The name has the whole width to itself on a phone, so it's never cut off; the buttons sit under it, beside the club. */}
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="contents lg:block lg:min-w-0"><div role="heading" aria-level={1} className="w-full text-[21px] lg:text-[19px] font-black leading-tight" style={{ color: 'var(--text-primary)', overflowWrap: 'anywhere' }} data-testid="live-name">{state.name}</div><div className="flex-1 min-w-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{state.round > 0 && state.status !== 'completed' ? `Round ${state.round} of ${state.totalRounds} · ` : ''}{state.club}</div></div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ReadOutsButton a={a} />
          {state.manage && <ShowOnScreen tournamentId={state.id} icon />}
          <span className="text-[12px] font-extrabold rounded-full px-2.5 py-1 shrink-0" data-testid="live-pill" style={{ background: state.status === 'in_progress' ? '#e5484d' : 'var(--bg-raised)', color: state.status === 'in_progress' ? '#fff' : 'var(--text-muted)' }}>{state.status === 'in_progress' ? '● Live' : state.status === 'completed' ? 'Finished' : 'Soon'}</span>
        </div>
      </div>
      <ReadOutsBar a={a} />
      {yours && <YourCourt c={yours} mine={mine} link={scoreLink(yours)} />}
      {/* A phone picks one at a time; a computer shows the board with the courts and rounds beside it. */}
      <div className="flex gap-1 rounded-full p-1 lg:hidden" style={{ background: 'var(--bg-raised)' }} role="tablist">
        {([['board', 'Leaderboard'], ['courts', 'Courts'], ['rounds', 'Rounds']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`tab-${k}`} className="flex-1 rounded-full text-[13px] font-bold"
            style={{ minHeight: 34, background: tab === k ? 'var(--bg-surface)' : 'transparent', color: tab === k ? 'var(--text-primary)' : 'var(--text-muted)' }}>{l}</button>
        ))}
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-6 lg:items-start">
        <div className={`${tab === 'board' ? 'flex' : 'hidden'} lg:flex flex-col gap-2`} data-testid="live-rows">
          {state.rows.length ? state.rows.map(r => <Row key={r.id} r={r} me={mine.has(r.id)} leader={leader} />) : <div className="p-4 text-sm rounded-2xl" style={{ color: 'var(--text-muted)', background: 'var(--bg-surface)' }}>No players yet.</div>}
        </div>
      <div className="lg:flex lg:flex-col lg:gap-5">
        <div className={`${tab === 'courts' ? 'flex' : 'hidden'} lg:flex flex-col gap-2`} data-testid="live-courts" style={{ color: 'var(--text-primary)' }}>
          <h2 className="hidden lg:block text-[16px] font-black px-1">Courts</h2>
          {state.courts.length ? state.courts.map(c => <div key={c.matchId} className={c === yours && state.courts.length > 1 ? 'hidden lg:block' : ''}><CourtCard c={c} link={scoreLink(c)} /></div>) : <div className="text-sm p-3" style={{ color: 'var(--text-muted)' }}>No round is being played right now.</div>}
          {state.sitting.length > 0 && <div className="text-[13px] px-1" style={{ color: 'var(--text-muted)' }}>Sitting out: {state.sitting.join(', ')}</div>}
        </div>
        <div className={`${tab === 'rounds' ? 'flex' : 'hidden'} lg:flex flex-col gap-2`} data-testid="live-rounds" style={{ color: 'var(--text-primary)' }}>
          <h2 className="hidden lg:block text-[16px] font-black px-1">Rounds</h2>
          {state.rounds.map(r => (
            <div key={r.round} className="rounded-2xl p-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <div className="text-[12.5px] font-extrabold mb-1" style={{ color: 'var(--text-muted)' }}>Round {r.round}</div>
              {r.matches.map((m, i) => <div key={i} className="flex justify-between text-[13.5px] py-0.5"><span className="truncate">{m.court}: {pair(m.t1)} vs {pair(m.t2)}</span><span className="font-bold tabular-nums shrink-0 ml-2">{m.done ? `${m.a ?? 0} – ${m.b ?? 0}` : 'On now'}</span></div>)}
            </div>
          ))}
        </div>
      </div>
      </div>
    </div>
  )
}
