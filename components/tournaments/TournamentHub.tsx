'use client'

import { TrophyIcon } from '@/components/ui/Icons'
import Glyph from '@/components/ui/Glyph'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { VENUES } from '@/lib/venues'
import { formatDate } from '@/lib/utils'
import { formatName, isPairFormat, isRotationFormat, normalizeSettings } from '@/lib/tournament-formats'
import {
  bracketRounds, canEditResult, champion, matchTeams, nextStep, pairTable, pairViews, playerName, progressLabel,
  type VMatch, type VPlayer, type VTournament,
} from '@/lib/tournament-view'
import MatchCard, { type MatchCardData } from './MatchCard'
import PairsEditor from './PairsEditor'
import Bracket from './Bracket'
import StandingsTable from './StandingsTable'
import ShareMenu from './ShareMenu'
import ShowOnScreen from '@/components/live/ShowOnScreen'
import { Hero, HeroChip, HeroProgress, NumTile, Pill, RankTile, SectionLabel } from '@/components/ui/BoardBits'
import Sheet from '@/components/ui/Sheet'
import { endSummary, endedLine, endedOf, needsResults, STALE_DAYS } from '@/lib/tournament-end'

type Person = { id: string; full_name: string | null; nickname: string | null }
type Tournament = VTournament & { name: string; venue_slug: string; date: string }

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const

export default function TournamentHub({
  tournament, tournamentPlayers, matches, allPlayers, canManage, currentUserId, today = '',
}: {
  tournament: Tournament
  tournamentPlayers: VPlayer[]
  matches: VMatch[]
  allPlayers: Person[]
  canManage: boolean
  currentUserId: string
  /** The club's date today, so a live tournament whose day has gone shows "Needs results". */
  today?: string
}) {
  const router = useRouter()
  const t = tournament
  const venue = VENUES.find(v => v.slug === t.venue_slug)
  const pairFormat = isPairFormat(t.format)
  const settings = normalizeSettings(t.format, t.settings)
  const [busy, setBusy] = useState<'generate' | 'roster' | null>(null)
  const [submitting, setSubmitting] = useState<string | null>(null)
  const [showRoster, setShowRoster] = useState(tournamentPlayers.length === 0)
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
  const courtName = (id: string) => venue?.courts.find(c => c.id === id)?.name ?? id
  const stage = (m: VMatch) => m.stage ?? 'round'

  const mineRows = useMemo(() => new Set(tournamentPlayers.filter(p => p.player_id === currentUserId).map(p => p.id)), [tournamentPlayers, currentUserId])
  const canScore = (m: VMatch) => m.status === 'pending' && (canManage || [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id].some(id => mineRows.has(id)))
  const toCard = (m: VMatch): MatchCardData => {
    const tm = matchTeams(m, tournamentPlayers, pairFormat)
    return { id: m.id, heading: m.label ?? `Round ${m.round_number}`, court: courtName(m.court_id), later: (m.wave ?? 1) > 1, team1: tm.team1, team2: tm.team2, score1: m.team1_score, score2: m.team2_score, done: m.status === 'completed' }
  }

  const pending = matches.filter(m => m.status !== 'completed')
  const active = pending.length ? Math.min(...pending.map(m => m.round_number)) : 0
  const toPlay = pending.filter(m => m.round_number === active)
  const roundTotal = matches.filter(m => m.round_number === active).length
  const roundScored = roundTotal - toPlay.length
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
  const editScoreFn = async (matchId: string, s1: number, s2: number) => {
    const { ok, data } = await post('/api/tournament-match-score', { matchId, team1Score: s1, team2Score: s2, edit: true })
    if (!ok) { toast.error(data.error ?? 'Could not change the score'); return }
    toast.success('Score corrected')
    router.refresh()
  }
  const submitScore = async (matchId: string, s1: number, s2: number) => {
    setSubmitting(matchId)
    const { ok, data } = await post('/api/tournament-match-score', { matchId, team1Score: s1, team2Score: s2 })
    setSubmitting(null)
    if (!ok) { toast.error(data.error ?? 'Could not save the score'); return }
    toast.success(data.finished ? 'Score saved. The tournament is finished!' : 'Score saved')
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
  const statusChip = overdue ? { label: 'Needs results', bg: '', fg: '' } : ended ? { label: 'Ended', bg: '', fg: '' } : t.status === 'in_progress' ? { label: 'Live', bg: 'var(--brand-primary-muted)', fg: 'var(--brand-primary-text)' }
    : t.status === 'completed' ? { label: 'Finished', bg: 'var(--bg-raised)', fg: 'var(--text-muted)' } : { label: 'Draft', bg: 'var(--brand-yellow-muted)', fg: 'var(--text-primary)' }
  const noTies = (m: VMatch) => stage(m) === 'ko' || stage(m) === 'third_place'
  const playedCount = matches.filter(m => m.status === 'completed').length
  // How far through: rotation formats by round (and the matches scored in it), the others by matches played.
  const heroProgress = noResults ? 0 : t.status === 'completed' ? 1 : matches.length === 0 ? 0
    : isRotationFormat(t.format) && t.total_rounds > 0 ? ((active > 0 ? active - 1 : t.total_rounds) + (roundTotal ? roundScored / roundTotal : 0)) / t.total_rounds
    : playedCount / matches.length
  // The signed-in player's next match: in the round being played first, then any later one already drawn.
  const isMine = (m: VMatch) => [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id].some(id => id && mineRows.has(id))
  const myNext = mineRows.size ? [...pending].sort((a, b) => a.round_number - b.round_number || (a.wave ?? 1) - (b.wave ?? 1)).find(isMine) ?? null : null

  return (
    <div className="w-full max-w-[1100px] mx-auto space-y-4">
      <Hero testId="tournament-hero">
        <div className="flex items-center gap-2 flex-wrap">
          <Pill>{formatName(t.format)}</Pill>
          <HeroChip tone={t.status === 'in_progress' && !overdue ? 'live' : 'glass'}>
            {overdue && <span aria-hidden className="rounded-full" style={{ width: 7, height: 7, background: '#fbbf24' }} />}
            {t.status === 'in_progress' && !overdue && <span aria-hidden className="rounded-full" style={{ width: 7, height: 7, background: '#22b06c' }} />}
            <span data-testid="status">{statusChip.label}</span>
          </HeroChip>
          {t.status !== 'draft' && <span className="ml-auto"><ShareMenu tournamentId={t.id} name={t.name} club={venue?.name ?? t.venue_slug} onBlue /></span>}
        </div>
        <h1 className="text-[26px] md:text-[32px] font-black leading-tight mt-3" data-testid="title" style={{ border: 0, padding: 0, color: '#fff', letterSpacing: '-0.02em' }}>{t.name}</h1>
        <p className="text-[13px] mt-1" style={{ color: '#dbe7ff' }} data-testid="subtitle">
          {formatName(t.format)} · {venue?.name ?? t.venue_slug} · {formatDate(t.date)}{tournamentPlayers.length > 0 ? ` · ${tournamentPlayers.length} players` : ''}
        </p>
        <div className="flex items-center justify-between gap-3 mt-4 text-[12px] font-extrabold uppercase" style={{ color: '#dbe7ff', letterSpacing: '0.04em' }}>
          <span data-testid="progress" className="normal-case" style={{ letterSpacing: 0 }}>{ended ? endedLine(ended) : progress}</span>
          {matches.length > 0 && <span className="normal-case font-bold" style={{ letterSpacing: 0 }}>{playedCount} of {matches.length} {matches.length === 1 ? 'match' : 'matches'} played</span>}
        </div>
        <HeroProgress value={heroProgress} testId="round-bar" />
      </Hero>

      {myNext && (
        <div data-testid="your-match">
          <SectionLabel>Your next match</SectionLabel>
          <div className="rounded-[20px] p-3.5 flex items-center gap-3" style={{ background: 'var(--bg-surface)', border: '1px solid rgba(212,245,60,.45)', boxShadow: 'var(--shadow-float)' }}>
            <NumTile top="COURT" big={/^Court\s+(\d+)$/i.exec(courtName(myNext.court_id).trim())?.[1] ?? '–'} size={46} />
            <span className="flex-1 min-w-0">
              <span className="block text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.08em', color: 'var(--text-muted)' }}>{myNext.label ?? `Round ${myNext.round_number}`}{myNext.round_number === active ? ' · up next' : ''}</span>
              <span className="block text-[15px] font-black leading-snug">{toCard(myNext).team1} <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>vs</span> {toCard(myNext).team2}</span>
            </span>
            {canScore(myNext) && myNext.round_number === active && (
              <a href={`#m-${myNext.id}`} className="shrink-0 rounded-full px-3.5 py-2 text-[13px] font-black" style={{ background: '#d4f53c', color: '#17240a' }} data-testid="your-match-score">Enter score</a>
            )}
          </div>
        </div>
      )}

      {rounds.length > 0 && (
        <nav className="flex gap-2 flex-wrap" aria-label="Jump to" data-testid="section-chips">
          {[['sec-bracket', t.format === 'groups_knockout' ? 'Knockout' : 'Bracket'], ...(toPlay.length ? [['to-play-anchor', 'Matches']] : []), ...(doneByRound.length ? [['results-anchor', 'Results']] : []), ...(pairs.length ? [['pairs-anchor', 'Players']] : [])].map(([id, label], i) => (
            <a key={id} href={`#${id}`} className="rounded-full px-3.5 py-1.5 text-[12.5px] font-extrabold" style={i === 0 ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } : { background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>{label}</a>
          ))}
        </nav>
      )}

      {winner && (
        <div className="rounded-[20px] p-4 flex items-center gap-3" data-testid="champion" style={{ background: 'linear-gradient(160deg, #f7d25a, #e0a921)', color: '#2a1d00' }}>
          <span aria-hidden className="text-[30px]"><Glyph name="trophy" /></span><div>
          <div className="text-[11px] font-bold uppercase tracking-wide opacity-80">{t.format === 'americano' || t.format === 'mexicano' ? 'Top of the leaderboard' : 'Champions'}</div>
          <div className="text-xl font-black mt-0.5">{winner.name}</div>
          {winner.runnerUp && <div className="text-sm mt-0.5 opacity-80">Runners-up: {winner.runnerUp}</div>}
          {ended?.early && <div className="text-[12px] font-extrabold mt-1 opacity-80" data-testid="ended-early">{endedLine(ended)}</div>}
          </div>
        </div>
      )}

      {overdue && (canManage ? (
        <div className="rounded-[20px] p-4" data-testid="needs-results" style={{ ...card, border: '1px solid rgba(251,191,36,.5)', background: 'linear-gradient(180deg, rgba(251,191,36,.10), var(--bg-surface))' }}>
          <div className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>This was on {formatDate(t.date)}</div>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>
            {progress}{matches.length > 0 ? ` · ${playedCount} of ${matches.length} ${matches.length === 1 ? 'match' : 'matches'} scored` : ''}. Add the scores you have, or end it with what&apos;s been played. If nothing changes, it ends by itself {STALE_DAYS} days after the day.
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
        <Sheet label="End tournament" title={`End ${t.name}?`} onClose={() => setEnding(null)} action={ending === 'busy' ? 'Ending…' : 'End it'} onAction={endNow} busy={ending === 'busy'} cancelText="Keep it going" testId="end-sheet">
          <ul className="mt-4 space-y-2.5 text-[14px]" style={{ color: 'var(--text-primary)' }}>
            <li className="flex gap-2.5"><span aria-hidden className="pt-0.5"><TrophyIcon size={14} /></span><span>Final standings use the <b>matches already scored</b>.</span></li>
            {endWhat.unplayed > 0 && <li className="flex gap-2.5"><span aria-hidden>✂️</span><span>{endWhat.unplayed} unplayed {endWhat.unplayed === 1 ? 'match is' : 'matches are'} dropped.</span></li>}
            <li className="flex gap-2.5"><span aria-hidden><Glyph name="bell" /></span><span>Players get the result, or a note that it ended.</span></li>
          </ul>
          {endWhat.scored === 0 && <div className="rounded-[14px] p-3 mt-4 text-[13px]" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} data-testid="end-no-scores">No matches were scored, so this will end <b style={{ color: 'var(--text-primary)' }}>with no results</b>.</div>}
        </Sheet>
      )}

      {canManage && t.status !== 'completed' && (
        <div className="rounded-2xl p-4 space-y-2" style={card} data-testid="next-step">
          {step.kind === 'generate' && (
            <button className="btn-main" disabled={busy === 'generate'} onClick={generate} data-testid="generate">
              {busy === 'generate' ? 'Working…' : step.label}
            </button>
          )}
          <p className="text-sm" style={{ color: 'var(--text-muted)' }} data-testid="hint">{step.hint}</p>
          {t.status === 'in_progress' && !overdue && (
            <button type="button" onClick={() => setEnding('ask')} className="text-[13px] font-bold" style={{ color: 'var(--text-muted)', textDecoration: 'underline' }} data-testid="end-early">End the tournament now</button>
          )}
        </div>
      )}

      {canManage && pairFormat && t.status === 'draft' && matches.length === 0 && (
        <PairsEditor tournamentId={t.id} players={tournamentPlayers} usesSeeds={t.format !== 'fixed_round_robin'} onChanged={() => router.refresh()} />
      )}

      {canManage && (
        <div className="rounded-2xl p-4" style={card} data-testid="roster">
          <button onClick={() => setShowRoster(!showRoster)} className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--text-muted)' }} aria-expanded={showRoster}>
            <span aria-hidden>{showRoster ? '▼' : '▶'}</span><span>Players ({tournamentPlayers.length})</span>
          </button>
          {showRoster && (
            <div className="mt-3 space-y-3">
              {locked && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{t.status === 'completed' ? 'This tournament is finished.' : 'The players are fixed once this format has started.'}</p>}
              {tournamentPlayers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {tournamentPlayers.map(p => (
                    <span key={p.id} className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full" data-testid="roster-chip"
                      style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
                      {playerName(p)}
                      {!locked && !inMatch.has(p.id) && <button aria-label={`Remove ${playerName(p)}`} disabled={busy === 'roster'} onClick={() => roster({ action: 'remove', rowId: p.id })} style={{ color: 'var(--brand-crimson)' }}>×</button>}
                    </span>
                  ))}
                </div>
              )}
              {!locked && (
                <>
                  <div className="flex gap-2">
                    <input type="text" className="input text-sm flex-1" placeholder="Add a guest without an account" maxLength={40} value={guestText} onChange={e => setGuestText(e.target.value)}
                      onKeyDown={async e => { if (e.key === 'Enter' && guestText.trim()) { e.preventDefault(); if (await roster({ action: 'add', guestName: guestText })) setGuestText('') } }} data-testid="roster-guest" />
                    <button className="btn btn-sm" disabled={busy === 'roster' || !guestText.trim()} onClick={async () => { if (await roster({ action: 'add', guestName: guestText })) setGuestText('') }} data-testid="roster-add-guest">Add</button>
                  </div>
                  <input type="search" className="input text-sm" placeholder="Search club members" value={search} onChange={e => setSearch(e.target.value)} />
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {addable.map(p => (
                      <button key={p.id} onClick={() => roster({ action: 'add', playerId: p.id })} disabled={busy === 'roster'}
                        className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-left text-sm" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
                        {p.nickname ?? p.full_name}<span style={{ color: 'var(--brand-primary-text)' }}>+</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* the pairs, for everyone, once they exist and the pairs are not being edited */}
      {pairFormat && pairs.length > 0 && !(canManage && t.status === 'draft' && matches.length === 0) && (
        <details className="rounded-[20px] p-4 scroll-mt-20" style={card} data-testid="pairs-view" id="pairs-anchor">
          <summary className="text-sm font-bold" style={{ color: 'var(--text-muted)', cursor: 'pointer' }}>Pairs ({pairs.length})</summary>
          <ol className="mt-3 space-y-1">
            {pairs.map(p => <li key={p.no} className="text-sm flex gap-2" style={{ color: 'var(--text-primary)' }}><span className="w-5 font-bold" style={{ color: 'var(--brand-primary-text)' }}>{p.seed}</span>{p.name}</li>)}
          </ol>
        </details>
      )}

      {isRotationFormat(t.format) && t.status !== 'draft' && !noResults && (
        <div className="flex flex-wrap gap-2" data-testid="live-links">
          <a href={`/tournaments/${t.id}/live`} className="flex-1 text-center rounded-full py-2.5 text-[13.5px] font-extrabold" style={{ background: 'var(--brand-primary)', color: '#fff', minWidth: 140 }} data-testid="follow-live">{t.status === 'completed' ? 'Final leaderboard' : '● Follow live'}</a>
          {canManage && <ShowOnScreen tournamentId={t.id} />}
        </div>
      )}

      <div className={`space-y-4 empty:hidden${isRotationFormat(t.format) ? ' xl:space-y-0 xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-4 xl:items-start' : ''}`}>
      {toPlay.length > 0 && (
        <div data-testid="to-play" id="to-play-anchor" className="scroll-mt-20">
          <SectionLabel>To play{isRotationFormat(t.format) ? `: round ${active}` : ''}</SectionLabel>
          <div className="space-y-2">
            {toPlay.map(m => <MatchCard key={m.id} m={toCard(m)} canScore={canScore(m)} noTies={noTies(m)} submitting={submitting === m.id} onSubmit={submitScore} liveHref={isRotationFormat(t.format) ? `/tournaments/${t.id}/score/${m.id}` : null} />)}
          </div>
        </div>
      )}

      {rrTable.length > 0 && <StandingsTable title="Standings" rows={rrTable} testId="rr-table" />}

      {groupTables.length > 0 && (
        <div className="space-y-3" data-testid="group-tables">
          {groupTables.map(({ g, rows }) => <StandingsTable key={g} title={`Group ${g}`} rows={rows} testId={`group-${g}`} />)}
        </div>
      )}

      {rounds.length > 0 && (
        <div className="rounded-[20px] p-4 scroll-mt-20" style={card} id="sec-bracket">
          <SectionLabel>{t.format === 'groups_knockout' ? 'Knockout' : 'Bracket'}</SectionLabel>
          <Bracket rounds={rounds} byes={byes} />
        </div>
      )}

      {isRotationFormat(t.format) && leaderboard.length > 0 && matches.length > 0 && (
        <div className={toPlay.length > 0 ? 'xl:col-start-2 xl:row-start-1' : 'xl:col-span-2'} data-testid="leaderboard">
          <SectionLabel>Leaderboard</SectionLabel>
          <div className="rounded-[20px] p-2" style={card}>
            {leaderboard.map((p, i) => {
              const me = !!currentUserId && p.player_id === currentUserId
              return (
                <div key={p.id} className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl" data-testid="leader-row" data-me={me ? 'yes' : undefined}
                  style={me ? { background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)' } : { border: '1px solid transparent' }}>
                  <RankTile rank={i + 1} size={30} medals={p.games_played > 0} />
                  <span className="flex-1 min-w-0 truncate text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>
                    {playerName(p)}{me && <span className="ml-1.5 text-[11px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>YOU</span>}
                  </span>
                  <span className="text-[12px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{p.games_won} of {p.games_played} won</span>
                  <span className="w-9 text-right text-[18px] font-black tabular-nums" style={{ color: 'var(--label-blue)' }}>{p.total_points}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      </div>

      {doneByRound.length > 0 && (
        <div className="space-y-2 scroll-mt-20" data-testid="results" id="results-anchor">
          <SectionLabel>Results</SectionLabel>
          {doneByRound.map(([round, ms], i) => (
            <details key={round} open={i === 0} className="rounded-[20px] p-3" style={card}>
              <summary className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)', cursor: 'pointer' }}>
                {ms[0].stage === 'group' ? `Group stage, round ${round}` : ms.some(m => stage(m) === 'ko') ? ms.find(m => stage(m) === 'ko')?.label ?? `Round ${round}` : `Round ${round}`} ({ms.length})
              </summary>
              <div className="space-y-2 mt-2">{ms.map(m => <MatchCard key={m.id} m={toCard(m)} canScore={false} noTies={noTies(m)} submitting={false} onSubmit={submitScore} canEdit={canManage && canEditResult(t.format, m, matches)} onEdit={editScoreFn} />)}</div>
            </details>
          ))}
        </div>
      )}
    </div>
  )
}
