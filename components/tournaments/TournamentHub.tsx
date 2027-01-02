'use client'

import Glyph from '@/components/ui/Glyph'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { VENUES } from '@/lib/venues'
import { formatDate } from '@/lib/utils'
import { formatName, isPairFormat, isRotationFormat, normalizeSettings } from '@/lib/tournament-formats'
import {
  bracketRounds, canEditResult, champion, matchesInAll, matchSides, matchTeams, nextStep, pairTable, pairViews, playerName, progressLabel, shortNames,
  type VMatch, type VPlayer, type VTournament,
} from '@/lib/tournament-view'
import MatchRow, { courtNumber, type MatchRowData } from './MatchRow'
import ScoreSheet, { type ScoreFor } from './ScoreSheet'
import PairsEditor from './PairsEditor'
import Bracket from './Bracket'
import StandingsTable from './StandingsTable'
import ShareMenu from './ShareMenu'
import SignupPanel, { CancelTournament, WhoIn, shareTournament, type SignupFacts } from './SignupPanel'
import type { SignupForm } from './SignupFields'
import type { SignupView } from '@/lib/tournament-signup-server'
import ShowOnScreen from '@/components/live/ShowOnScreen'
import { ActionRow, FactRows, GOLD_BG, GOLD_INK, Hero, HeroChip, HeroProgress, ListHead, NumTile, PhoneTabs, RankTile, RowBox } from '@/components/ui/BoardBits'
import Sheet from '@/components/ui/Sheet'
import { endSummary, endedLine, endedOf, needsResults, STALE_DAYS } from '@/lib/tournament-end'
import { usePlace } from '@/lib/use-place'

type Person = { id: string; full_name: string | null; nickname: string | null }
type Tournament = VTournament & { name: string; venue_slug: string; date: string }
type Tab = 'table' | 'ko' | 'matches' | 'info'
const PLACE = ['1st', '2nd', '3rd']
const place = (n: number) => PLACE[n - 1] ?? `${n}th`

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const

export default function TournamentHub({
  tournament, courts, tournamentPlayers, matches, allPlayers, canManage, currentUserId, today = '', signup = null,
}: {
  tournament: Tournament
  /** Court id → name. */
  courts: Record<string, string>
  tournamentPlayers: VPlayer[]
  matches: VMatch[]
  allPlayers: Person[]
  canManage: boolean
  currentUserId: string
  /** The club's date today, so a live tournament whose day has gone shows "Needs results". */
  today?: string
  /** Sign-ups (database 075): what this person sees, the facts, and the organiser's settings. */
  signup?: { view: SignupView; show: boolean; facts: SignupFacts; initial: SignupForm } | null
}) {
  const router = useRouter()
  const t = tournament
  const venue = VENUES.find(v => v.slug === t.venue_slug)
  const pairFormat = isPairFormat(t.format)
  const settings = normalizeSettings(t.format, t.settings)
  const [busy, setBusy] = useState<'generate' | 'roster' | null>(null)
  const [saving, setSaving] = useState(false)
  const [scoring, setScoring] = useState<ScoreFor | null>(null)
  const [picked, setPicked] = usePlace<Tab | null>('tab', null)
  const [search, setSearch] = useState('')
  const [guestText, setGuestText] = useState('')
  const [ending, setEnding] = useState<'ask' | 'busy' | null>(null)
  const overdue = !!today && needsResults(t, today)
  const ended = t.status === 'completed' ? endedOf(t as any) : null
  const noResults = !!ended && ended.scored === 0
  const endWhat = endSummary(matches)
  const endNow = async () => {
    setEnding('busy')
    const res = await fetch('/api/tournaments/end', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tournamentId: t.id }) }).catch(() => null)
    const d = await res?.json().catch(() => ({})) ?? {}
    setEnding(null)
    if (!res?.ok) { toast.error(d.error ?? 'Could not end the tournament. Please try again.'); return }
    toast.success(d.message ?? 'Ended.')
    router.refresh()
  }

  const step = nextStep(t, tournamentPlayers, matches)
  const progress = progressLabel(t, matches)
  const courtName = (id: string) => courts[id] ?? 'Court'
  const stage = (m: VMatch) => m.stage ?? 'round'

  const mineRows = useMemo(() => new Set(tournamentPlayers.filter(p => p.player_id === currentUserId).map(p => p.id)), [tournamentPlayers, currentUserId])
  const canScore = (m: VMatch) => m.status === 'pending' && (canManage || [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id].some(id => mineRows.has(id)))
  const names = useMemo(() => shortNames(tournamentPlayers), [tournamentPlayers])
  const rotation = isRotationFormat(t.format)
  const headingOf = (m: VMatch) => m.label ?? `Round ${m.round_number}`
  const toRow = (m: VMatch): MatchRowData => {
    const w = matchSides(m, names, mineRows), done = m.status === 'completed'
    const live = !done && (m.live_team1 ?? 0) + (m.live_team2 ?? 0) > 0
    return { id: m.id, court: courtName(m.court_id), side1: w.side1, side2: w.side2, later: (m.wave ?? 1) > 1, done, live, score1: live ? m.live_team1 ?? 0 : m.team1_score, score2: live ? m.live_team2 ?? 0 : m.team2_score }
  }
  const openScore = (m: VMatch, edit = false) => {
    const r = toRow(m)
    setScoring({ id: m.id, court: r.court, heading: headingOf(m), side1: r.side1, side2: r.side2, score1: edit ? m.team1_score : null, score2: edit ? m.team2_score : null, edit, noTies: noTies(m), liveHref: !edit && rotation ? `/tournaments/${t.id}/score/${m.id}` : null })
  }

  const pending = matches.filter(m => m.status !== 'completed')
  const active = pending.length ? Math.min(...pending.map(m => m.round_number)) : 0
  const toPlay = pending.filter(m => m.round_number === active)
  const doneByRound = useMemo(() => {
    const out = new Map<number, VMatch[]>()
    for (const m of matches.filter(x => x.status === 'completed')) out.set(m.round_number, [...(out.get(m.round_number) ?? []), m])
    return Array.from(out.entries()).sort((a, b) => b[0] - a[0])
  }, [matches])

  const inMatch = useMemo(() => new Set(matches.flatMap(m => [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id])), [matches])
  const locked = t.status === 'completed' || (!isRotationFormat(t.format) && t.status !== 'draft')
  const rosterIds = new Set(tournamentPlayers.map(p => p.player_id).filter(Boolean))
  const addable = allPlayers.filter(p => !rosterIds.has(p.id) && (!search || `${p.nickname ?? ''} ${p.full_name ?? ''}`.toLowerCase().includes(search.toLowerCase())))

  const post = async (url: string, body: Record<string, unknown>) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok, data }
  }
  const generate = async () => {
    setBusy('generate')
    const { ok, data } = await post('/api/tournaments/generate', { tournamentId: t.id })
    setBusy(null)
    if (!ok) { toast.error(data.error ?? 'Could not make the next matches'); return }
    toast.success(data.message ?? 'Done')
    router.refresh()
  }
  const roster = async (body: Record<string, unknown>) => {
    setBusy('roster')
    const { ok, data } = await post('/api/tournaments/roster', { tournamentId: t.id, ...body })
    setBusy(null)
    if (!ok) { toast.error(data.error ?? 'Could not change the players'); return false }
    router.refresh()
    return true
  }
  const saveScore = async (a: number, b: number) => {
    if (!scoring) return
    setSaving(true)
    const { ok, data } = await post('/api/tournament-match-score', { matchId: scoring.id, team1Score: a, team2Score: b, ...(scoring.edit ? { edit: true } : {}) })
    setSaving(false)
    if (!ok) { toast.error(data.error ?? (scoring.edit ? 'Could not change the score' : 'Could not save the score')); return }
    toast.success(scoring.edit ? 'Score corrected' : data.finished ? 'Score saved. The tournament is finished!' : 'Score saved')
    setScoring(null)
    router.refresh()
  }

  // ---- what to show
  const pairs = pairViews(tournamentPlayers)
  const leaderboard = [...tournamentPlayers].sort((a, b) => b.total_points - a.total_points)
  const rrTable = t.format === 'fixed_round_robin' && matches.length > 0 ? pairTable(tournamentPlayers, matches, null) : []
  const groupLabels = Array.from(new Set(pairs.map(p => p.group).filter(Boolean) as string[])).sort()
  const groupTables = t.format === 'groups_knockout' ? groupLabels.map(g => ({ g, rows: pairTable(tournamentPlayers, matches, g, settings.advance ?? 2) })) : []
  const rounds = bracketRounds(matches, tournamentPlayers)
  const byes = (() => {
    if (t.format !== 'single_elim' || rounds.length === 0) return [] as string[]
    const first = Math.min(...matches.filter(m => stage(m) === 'ko').map(m => m.round_number))
    const inFirst = new Set(matches.filter(m => stage(m) === 'ko' && m.round_number === first).flatMap(m => { const tm = matchTeams(m, tournamentPlayers, true); return [tm.pair1, tm.pair2] }))
    return pairs.filter(p => !inFirst.has(p.no)).map(p => p.name)
  })()
  const winner = (() => {
    if (t.status !== 'completed' || noResults) return null
    if (t.format === 'single_elim' || t.format === 'groups_knockout') return champion(matches, tournamentPlayers)
    if (t.format === 'fixed_round_robin') return rrTable[0] ? { name: rrTable[0].name, runnerUp: rrTable[1]?.name ?? '' } : null
    return leaderboard[0] ? { name: playerName(leaderboard[0]), runnerUp: leaderboard[1] ? playerName(leaderboard[1]) : '' } : null
  })()
  const cancelled = t.status === 'cancelled', draft = t.status === 'draft', over = t.status === 'completed', on = t.status === 'in_progress'
  const v = signup?.view ?? null, open = !!v?.on && v.settings.signupOpen
  const status = cancelled ? 'Cancelled' : overdue ? 'Needs results' : ended ? 'Ended' : on ? 'Live' : over ? 'Finished'
    : open ? (v!.state !== 'open' ? 'Sign-ups closed' : v!.left === 0 ? 'Full' : 'Sign-ups open') : 'Not started'
  const playedCount = matches.filter(m => m.status === 'completed').length, inAll = matchesInAll(t, matches)
  const noTies = (m: VMatch) => stage(m) === 'ko' || stage(m) === 'third_place'
  // The signed-in player's next match: in the round being played first, then any later one already drawn.
  const isMine = (m: VMatch) => [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id].some(id => id && mineRows.has(id))
  const myNext = mineRows.size ? [...pending].sort((a, b) => a.round_number - b.round_number || (a.wave ?? 1) - (b.wave ?? 1)).find(isMine) ?? null : null
  const max = v?.settings.maxPlayers ?? null

  // The bar in the header: spots before it starts, matches once it's on.
  const bar = cancelled ? null
    : draft && matches.length === 0 ? (open ? { left: `${v!.taken}${max ? ` of ${max}` : ''} in`, right: v!.left == null || v!.state !== 'open' ? '' : v!.left === 0 ? 'No spots left' : `${v!.left} ${v!.left === 1 ? 'spot' : 'spots'} left`, value: max ? v!.taken / max : null } : null)
    : noResults ? { left: endedLine(ended!), right: '', value: null }
    : { left: `${playedCount} of ${inAll} ${inAll === 1 ? 'match' : 'matches'} played`, right: ended ? endedLine(ended) : '', value: over ? 1 : inAll ? playedCount / inAll : 0 }
  const second = over ? formatDate(t.date) : on && !/matches played/.test(progress) ? progress.replace(/:.*$/, '') : ''
  const when = draft || cancelled ? v?.startsText || formatDate(t.date) : (on && today && t.date !== today) ? formatDate(t.date) : ''

  // Tabs on a phone. On a computer everything shows, side by side.
  const started = matches.length > 0
  const tabs: { key: Tab; label: string }[] = [
    ...(rounds.length ? [{ key: 'ko' as Tab, label: t.format === 'groups_knockout' ? 'Knockout' : 'Bracket' }] : []),
    ...(rotation || rrTable.length || groupTables.length ? [{ key: 'table' as Tab, label: rotation ? 'Leaderboard' : rrTable.length ? 'Table' : 'Groups' }] : []),
    { key: 'matches', label: 'Matches' }, { key: 'info', label: canManage ? 'Players' : 'Info' },
  ]
  const tab = picked && tabs.some(x => x.key === picked) ? picked : tabs[0].key
  const pane = (k: Tab) => (started && !noResults && tab !== k ? 'hidden lg:block' : '')

  // Who won, in a sentence, and where the person looking came.
  const myPlace = rotation && over ? leaderboard.findIndex(p => p.player_id === currentUserId) : -1
  const nameIn = (p: VPlayer) => names.get(p.id) ?? playerName(p)
  const won = !winner ? null : rotation && leaderboard[0]
    ? { title: `${myPlace === 0 ? 'You' : nameIn(leaderboard[0])} won with ${leaderboard[0].total_points}`,
        line: myPlace > 0 ? `You came ${place(myPlace + 1)} with ${leaderboard[myPlace].total_points}` : leaderboard[1] ? `${nameIn(leaderboard[1])} came 2nd with ${leaderboard[1].total_points}` : '' }
    : { title: `${winner.name.replace(' & ', ' and ')} won`, line: winner.runnerUp ? `Runners-up: ${winner.runnerUp.replace(' & ', ' and ')}` : '' }

  const rounded = t.total_rounds > 1 && rotation ? `${t.total_rounds} rounds` : ''
  const facts = [
    { k: 'Format', v: [formatName(t.format), rounded, signup?.facts.points ? `to ${signup.facts.points}` : ''].filter(Boolean).join(', ') },
    ...(over || (on && !when) ? [] : [{ k: 'When', v: when }]),
    ...(signup?.facts.courts ? [{ k: 'Where', v: signup.facts.courts }] : []),
    ...(open ? [{ k: 'Entry', v: v!.price ? `${v!.price} each` : 'Free', testId: 'signup-entry' }] : []),
    ...(open && v!.settings.membersOnly ? [{ k: 'Who can join', v: 'Members only' }] : []),
    ...(v?.settings.prizes ? [{ k: 'Prizes', v: v.settings.prizes }] : []),
    ...(open && draft && v!.price && v!.refundText ? [{ k: 'Money back', v: v!.refundText.replace(/^Full refund u/, 'U').replace(/ \(.*\)$/, '') }] : []),
  ]
  const goodToKnow = <div data-testid="facts"><ListHead>Good to know</ListHead><FactRows rows={facts} /></div>

  const toPlayList = toPlay.length > 0 && (
    <div data-testid="to-play" id="to-play-anchor" className="scroll-mt-20">
      <ListHead note={canManage ? `${toPlay.length} to score` : on ? 'On now' : undefined}>{headingOf(toPlay[0]).startsWith('Group') ? `Group matches` : headingOf(toPlay[0])}</ListHead>
      <RowBox list>
        {toPlay.map(m => <MatchRow key={m.id} m={toRow(m)} onScore={canScore(m) && (canManage || m.id !== myNext?.id) ? () => openScore(m) : undefined} />)}
      </RowBox>
    </div>
  )

  // Before the start, people who joined and paid are listed with their payments; here, only the ones the club put in itself.
  const paidNames = new Set(open && draft ? (v!.entries ?? []).filter(e => e.status === 'paid').map(e => e.name) : [])
  const listed = open && draft ? tournamentPlayers.filter(p => !p.player_id || !paidNames.has(p.profiles?.full_name ?? '')) : tournamentPlayers

  const roster_ = (
    <div data-testid="roster">
      <ListHead note={locked || (open && draft) ? undefined : `${tournamentPlayers.length} in`}>{open && draft ? 'Added by the club' : 'Players'}</ListHead>
      <div className="rounded-[18px] p-4 space-y-3" style={card}>
        {locked && <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{over ? 'This tournament is finished.' : 'The players are fixed once this format has started.'}</p>}
        {listed.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {listed.map(p => (
              <span key={p.id} className="inline-flex items-center gap-1 text-[13.5px] font-bold pl-3 pr-3 rounded-full" data-testid="roster-chip" style={{ minHeight: 34, background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
                {playerName(p)}
                {!locked && !inMatch.has(p.id) && <button type="button" aria-label={`Remove ${playerName(p)}`} disabled={busy === 'roster'} onClick={() => roster({ action: 'remove', rowId: p.id })} className="-mr-2 grid place-items-center text-[16px]" style={{ width: 28, height: 32, color: 'var(--text-muted)' }}>×</button>}
              </span>
            ))}
          </div>
        )}
        {!locked && (
          <>
            <div className="flex gap-2">
              <input type="text" className="input text-sm flex-1" placeholder="Add a guest without an account" maxLength={40} value={guestText} onChange={e => setGuestText(e.target.value)}
                onKeyDown={async e => { if (e.key === 'Enter' && guestText.trim()) { e.preventDefault(); if (await roster({ action: 'add', guestName: guestText })) setGuestText('') } }} data-testid="roster-guest" />
              <button type="button" className="btn btn-sm" disabled={busy === 'roster' || !guestText.trim()} onClick={async () => { if (await roster({ action: 'add', guestName: guestText })) setGuestText('') }} data-testid="roster-add-guest">Add</button>
            </div>
            <input type="search" className="input text-sm" placeholder="Search club members" value={search} onChange={e => setSearch(e.target.value)} />
            {(draft || search.trim()) && <div className="max-h-48 overflow-y-auto space-y-1.5">
              {addable.map(p => (
                <button key={p.id} type="button" onClick={() => roster({ action: 'add', playerId: p.id })} disabled={busy === 'roster'}
                  className="w-full flex items-center justify-between px-3.5 rounded-[12px] text-left text-[14px] font-semibold" style={{ minHeight: 44, background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
                  {p.nickname ?? p.full_name}<span style={{ color: 'var(--label-blue)' }}>+</span>
                </button>
              ))}
            </div>}
          </>
        )}
      </div>
    </div>
  )

  const panel = signup?.show && v && (canManage || draft || cancelled) ? <SignupPanel t={signup.facts} view={v} me={currentUserId} initial={signup.initial} /> : null

  const infoPane = (
    <div className={`${pane('info')} space-y-4`}>
      {pairFormat && pairs.length > 0 && (
        <div data-testid="pairs-view" id="pairs-anchor" className="scroll-mt-20">
          <ListHead>Pairs</ListHead>
          <RowBox>{pairs.map(p => <div key={p.no} className="flex items-center gap-3 px-3.5 py-2.5 text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}><RankTile rank={p.seed} size={30} medals={false} />{p.name.replace(' & ', ' and ')}</div>)}</RowBox>
        </div>
      )}
      {canManage && !(pairFormat && locked && pairs.length > 0) && roster_}
      {canManage && panel}
      {goodToKnow}
    </div>
  )

  // Everything that runs or ends it, together at the bottom.
  const canCancel = canManage && !!signup?.show && (draft || on)
  const runIt = canManage && !cancelled && ((rotation && !draft && !noResults) || on || canCancel) && (
    <div data-testid="run-it">
      <ListHead>Run it</ListHead>
      <RowBox>
        {rotation && !draft && !noResults && <ShowOnScreen tournamentId={t.id} row />}
        {on && !overdue && <ActionRow icon="flag" title="End it now" sub="With the matches scored so far" onClick={() => setEnding('ask')} testId="end-early" />}
        {canCancel && <CancelTournament t={signup!.facts} view={v!} />}
      </RowBox>
    </div>
  )

  const joinedAlready = !canManage && v?.mine?.status === 'paid'

  return (
    <div className="w-full max-w-[1100px] mx-auto space-y-4" data-testid="tournament-hub">
      <Hero testId="tournament-hero">
        <div className="flex items-center gap-2 flex-wrap" style={{ minHeight: 36 }}>
          <HeroChip>
            {(on || (draft && open && status === 'Sign-ups open')) && <span aria-hidden className="rounded-full" style={{ width: 7, height: 7, background: overdue ? '#ffffff' : on ? '#ff5a5f' : '#d4f53c' }} />}
            <span data-testid="status">{status}</span>
          </HeroChip>
          {second && <HeroChip testId="hero-round">{second}</HeroChip>}
          {!draft && !cancelled ? <span className="ml-auto"><ShareMenu tournamentId={t.id} name={t.name} club={venue?.name ?? t.venue_slug} onBlue /></span>
            : draft && open && !joinedAlready ? <button type="button" onClick={() => shareTournament(t.id, t.name)} className="ml-auto rounded-full px-4 text-[13px] font-extrabold inline-flex items-center gap-1.5" style={{ minHeight: 36, background: 'rgba(255,255,255,.16)', color: '#fff' }} data-testid="signup-share"><Glyph name="share" /> Share</button> : null}
        </div>
        <h1 className="text-[26px] md:text-[32px] font-black leading-tight mt-3" data-testid="title" style={{ border: 0, padding: 0, color: '#fff', letterSpacing: '-0.02em' }}>{t.name}</h1>
        <p className="text-[13.5px] mt-1" style={{ color: '#dbe7ff' }} data-testid="subtitle">
          {[when, venue?.name ?? t.venue_slug, !open && tournamentPlayers.length > 0 ? `${tournamentPlayers.length} players` : open && !draft ? `${tournamentPlayers.length} players` : ''].filter(Boolean).join(' · ')}
        </p>
        {bar && (
          <>
            <div className="flex items-center justify-between gap-3 mt-4 text-[13px] font-extrabold" style={{ color: '#fff' }}><span data-testid="progress">{bar.left}</span><span>{bar.right}</span></div>
            {bar.value != null && <HeroProgress value={bar.value} testId="round-bar" />}
          </>
        )}
      </Hero>

      {won && (
        <div className="rounded-[20px] px-4 py-3.5 flex items-center gap-3.5" data-testid="champion" style={{ background: GOLD_BG, color: GOLD_INK }}>
          <span aria-hidden className="text-[32px] shrink-0"><Glyph name="trophy" /></span>
          <div className="min-w-0">
            <div className="text-[19px] font-black leading-tight">{won.title}</div>
            {won.line && <div className="text-[14px] mt-0.5">{won.line}</div>}
            {ended?.early && <div className="text-[12.5px] font-extrabold mt-1" data-testid="ended-early">{endedLine(ended)}</div>}
          </div>
        </div>
      )}

      {overdue && (canManage ? (
        <div className="rounded-[20px] p-4" data-testid="needs-results" style={{ ...card, border: '1px solid var(--brand-primary)' }}>
          <div className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>This was on {formatDate(t.date)}</div>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>
            Add the scores you have, or end it with what&apos;s been played. If nothing changes, it ends by itself {STALE_DAYS} days after the day.
          </p>
          <div className="flex gap-2 mt-3 flex-wrap">
            {toPlay.length > 0 && <a href="#to-play-anchor" className="flex-1 text-center rounded-full px-4 py-2.5 text-[13.5px] font-black" style={{ background: '#d4f53c', color: '#17240a', minWidth: 130 }} data-testid="needs-results-score">Enter scores</a>}
            <button type="button" onClick={() => setEnding('ask')} className="flex-1 rounded-full px-4 py-2.5 text-[13.5px] font-black" style={{ border: '1.5px solid var(--border)', color: 'var(--text-primary)', minWidth: 130 }} data-testid="end-tournament">End tournament</button>
          </div>
        </div>
      ) : (
        <div className="rounded-[20px] p-4 text-[13.5px]" style={{ ...card, color: 'var(--text-muted)' }} data-testid="waiting-results">Waiting for the organiser to add the results.</div>
      ))}

      {noResults && (
        <div className="rounded-[20px] p-4" style={card} data-testid="no-results">
          <div className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>Ended with no results</div>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>No matches were scored, so there&apos;s no winner this time.</p>
          <a href={canManage ? '/tournaments/new' : '/tournaments'} className="block text-center rounded-full px-4 py-2.5 mt-3 text-[13.5px] font-black" style={{ background: '#d4f53c', color: '#17240a' }} data-testid="run-again">{canManage ? 'Run it again' : 'See other tournaments'}</a>
        </div>
      )}

      {ending && (
        <Sheet title={`End ${t.name}?`} onClose={() => setEnding(null)} action={ending === 'busy' ? 'Ending…' : 'End it'} onAction={endNow} busy={ending === 'busy'} cancelText="Keep it going" testId="end-sheet">
          <ul className="mt-4 space-y-2.5 text-[14px]" style={{ color: 'var(--text-primary)' }}>
            <li className="flex gap-2.5"><span aria-hidden className="pt-0.5"><Glyph name="trophy" /></span><span>Final standings use the <b>matches already scored</b>.</span></li>
            {endWhat.unplayed > 0 && <li className="flex gap-2.5"><span aria-hidden className="pt-0.5"><Glyph name="cross" /></span><span>{endWhat.unplayed} unplayed {endWhat.unplayed === 1 ? 'match is' : 'matches are'} dropped.</span></li>}
            <li className="flex gap-2.5"><span aria-hidden className="pt-0.5"><Glyph name="bell" /></span><span>Players get the result, or a note that it ended.</span></li>
          </ul>
          {endWhat.scored === 0 && <div className="rounded-[14px] p-3 mt-4 text-[13px]" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="end-no-scores">No matches were scored, so this will end <b style={{ color: 'var(--text-primary)' }}>with no results</b>.</div>}
        </Sheet>
      )}
      {scoring && <ScoreSheet key={scoring.id} m={scoring} busy={saving} onSave={saveScore} onClose={() => setScoring(null)} />}

      {/* The organiser's next step: draw the first round, or the next one */}
      {canManage && !over && !cancelled && (step.kind === 'generate' || !started) && (
        <div className="rounded-[20px] p-4" style={card} data-testid="next-step">
          {step.kind === 'generate' && <button type="button" className="btn-main btn-main-lime mb-2.5" disabled={busy === 'generate'} onClick={generate} data-testid="generate">{busy === 'generate' ? 'Working…' : step.label}</button>}
          <p className="text-[13.5px]" style={{ color: 'var(--text-muted)' }} data-testid="hint">{step.hint}</p>
        </div>
      )}
      {canManage && pairFormat && draft && !started && <PairsEditor tournamentId={t.id} players={tournamentPlayers} usesSeeds={t.format !== 'fixed_round_robin'} onChanged={() => router.refresh()} />}

      {/* Your match, one main button */}
      {myNext && !cancelled && (() => {
        const r = toRow(myNext), s = matchSides(myNext, names, mineRows), now = myNext.round_number === active && canScore(myNext)
        const n = courtNumber(r.court), mineName = s.mySide === 2 ? r.side2 : r.side1, other = s.mySide === 2 ? r.side1 : r.side2
        return (
          <div className="rounded-[20px] p-4" style={{ background: 'var(--bg-surface)', border: `1px solid ${now ? 'rgba(212,245,60,.55)' : 'var(--border)'}`, boxShadow: 'var(--shadow-float)' }} data-testid="your-match">
            <div className="flex items-center gap-3">
              <NumTile top="Court" big={n ?? '–'} size={48} />
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-extrabold" style={{ color: now ? 'var(--lime-text)' : 'var(--label-blue)' }}>{now ? (r.later ? 'You’re on next' : 'You’re on now') : `Your next match · ${headingOf(myNext)}`}</span>
                <span className="block text-[17px] font-black leading-snug" style={{ color: 'var(--text-primary)' }}>{mineName}</span>
                <span className="block text-[13.5px]" style={{ color: 'var(--text-muted)' }}>against {other}</span>
              </span>
              {r.live && <span className="shrink-0 text-[21px] font-black tabular-nums" style={{ color: 'var(--text-primary)' }}>{s.mySide === 2 ? `${r.score2}–${r.score1}` : `${r.score1}–${r.score2}`}</span>}
            </div>
            {now && (rotation ? (
              <>
                <a href={`/tournaments/${t.id}/score/${myNext.id}`} className="flex items-center justify-center rounded-full mt-3.5 text-[16px] font-extrabold" style={{ minHeight: 50, background: 'var(--lime)', color: '#0b1220' }} data-testid="score-live">Score this match</a>
                <button type="button" onClick={() => openScore(myNext)} className="block w-full text-[14px] font-extrabold -mb-2 mt-0.5" style={{ minHeight: 44, color: 'var(--label-blue)' }} data-testid="score-type">Or type in the final score</button>
              </>
            ) : (
              <button type="button" onClick={() => openScore(myNext)} className="flex w-full items-center justify-center rounded-full mt-3.5 text-[16px] font-extrabold" style={{ minHeight: 50, background: 'var(--lime)', color: '#0b1220' }} data-testid="score-type">Enter the score</button>
            ))}
          </div>
        )
      })()}

      {/* Before it starts: join, who's in, the facts. */}
      {(cancelled || !started) && !noResults && (
        <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5 lg:items-start">
          <div className="space-y-4" data-list="">
            {panel}
            {!cancelled && (canManage ? roster_ : v?.on ? <WhoIn view={v} /> : null)}
          </div>
          {!cancelled && <div className="space-y-4">{goodToKnow}{runIt}</div>}
        </div>
      )}

      {/* Once it's on (and when it's over). */}
      {started && !cancelled && (
        <>
          {canManage && toPlayList}
          {!noResults && <PhoneTabs tabs={tabs} value={tab} onPick={k => setPicked(k)} />}
          {rounds.length > 0 && !noResults && (
            <div className={`${pane('ko')} scroll-mt-20`} id="sec-bracket">
              <ListHead>{t.format === 'groups_knockout' ? 'Knockout' : 'Bracket'}</ListHead>
              <div className="rounded-[18px] p-4" style={card}><Bracket rounds={rounds} byes={byes} /></div>
            </div>
          )}
          <div className={noResults ? 'space-y-4' : 'space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5 lg:items-start'}>
            {!noResults && (
              <div className="space-y-4 lg:space-y-5 empty:hidden" data-list="">
              <div className={`${pane('matches')} space-y-4`}>
                {!canManage && toPlayList}
                {doneByRound.length === 0 && (canManage || !toPlay.length) && <div data-testid="no-matches-yet"><ListHead>Results</ListHead><div className="rounded-[18px] px-4 py-3.5 text-[14px]" style={{ ...card, color: 'var(--text-muted)' }}>Each score shows here as it comes in.</div></div>}
                {doneByRound.length > 0 && (
                  <div className="space-y-4 scroll-mt-20" data-testid="results" id="results-anchor">
                    {doneByRound.map(([round, ms]) => (
                      <div key={round}>
                        <ListHead note={round === active ? 'Scored' : undefined}>{ms[0].stage === 'group' ? `Group stage, round ${round}` : ms.some(m => stage(m) === 'ko') ? ms.find(m => stage(m) === 'ko')?.label ?? `Round ${round}` : `Round ${round}`}</ListHead>
                        <RowBox list>{ms.map(m => <MatchRow key={m.id} m={toRow(m)} onEdit={canManage && canEditResult(t.format, m, matches) ? () => openScore(m, true) : undefined} />)}</RowBox>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {canManage && infoPane}
              </div>
            )}
            <div className="space-y-4">
              {!noResults && rotation && (
                <div className={pane('table')} data-testid="leaderboard">
                  <div className="hidden lg:block"><ListHead>Leaderboard</ListHead></div>
                  <RowBox>
                    {leaderboard.map((p, i) => {
                      const me = !!currentUserId && p.player_id === currentUserId
                      return (
                        <div key={p.id} className="flex items-center gap-3 px-3.5 py-2.5" data-testid="leader-row" data-me={me ? 'yes' : undefined} style={me ? { background: 'var(--brand-primary-muted)', boxShadow: 'inset 3px 0 0 #3e86f5' } : undefined}>
                          <RankTile rank={i + 1} size={32} medals={p.games_played > 0} />
                          <span className="flex-1 min-w-0 truncate text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>{me ? 'You' : playerName(p)}</span>
                          <span className="text-[13px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>won {p.games_won}</span>
                          <span className="w-9 text-right text-[18px] font-black tabular-nums" style={{ color: 'var(--text-primary)' }}>{p.total_points}</span>
                        </div>
                      )
                    })}
                  </RowBox>
                  <div className="mt-3" data-testid="live-links"><RowBox><ActionRow icon={over ? 'trophy' : 'trend'} title={over ? 'Final leaderboard' : 'Follow live'} sub={over ? 'The finished board, ready to share' : 'Moves by itself as each court scores'} href={`/tournaments/${t.id}/live`} testId="follow-live" /></RowBox></div>
                </div>
              )}
              {!noResults && (rrTable.length > 0 || groupTables.length > 0) && (
                <div className={`${pane('table')} space-y-4`} data-testid={groupTables.length ? 'group-tables' : undefined}>
                  {rrTable.length > 0 && <StandingsTable title="Table" rows={rrTable} testId="rr-table" />}
                  {groupTables.map(({ g, rows }) => <StandingsTable key={g} title={`Group ${g}`} rows={rows} testId={`group-${g}`} />)}
                </div>
              )}
              {!canManage && infoPane}
              {runIt}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
