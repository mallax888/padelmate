'use client'
import ChatButton from '@/components/chat/ChatButton'
import Glyph from '@/components/ui/Glyph'
import FitRow from '@/components/ui/FitRow'
import Sheet, { LIME_PICKED } from '@/components/ui/Sheet'

import { fmtClock } from '@/lib/clock'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { getInitials } from '@/lib/utils'
import { addDaysStr, venueClock } from '@/lib/today'
import { skillLabelForRating } from '@/lib/skill-levels'
import {
  joinWarning, levelFit, levelNumber, qualityOf, QUALITY_LABEL, spreadOf, suggestTeams,
  RELIABLE_MATCHES, type JoinWarning, type Quality,
} from '@/lib/matchmaking'
import { getVenue, shortClub } from '@/lib/venues'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import Faces from '@/components/ui/Faces'
import { DayTile, dateTile } from '@/components/compete/Compete'
import { LIME } from '@/components/ui/PageHero'
import { usePlace } from '@/lib/use-place'

const lv = (r: number) => levelNumber(Number(r)).replace(/\.0$/, '')
const minutesOf = (m: { start_time: string; end_time: string }) => { const t = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5)); return (t(m.end_time) - t(m.start_time) + 1440) % 1440 }

type MatchPlayer = {
  id: string
  player_id: string
  status: string
  profiles: { id: string; full_name: string | null; nickname: string | null; skill_rating: number; skill_level?: string | null; avatar_url?: string | null } | null
}

type OpenMatch = {
  id: string
  date: string
  start_time: string
  end_time: string
  venue_slug: string
  match_type: string
  skill_min: number
  skill_max: number
  spots_total: number
  notes: string | null
  organizer_id: string
  booking_id?: string | null
  courts: { name: string; type: string } | null
  open_match_players: MatchPlayer[]
}

// Always derived from the numeric skill_rating (kept accurate by actual
// match results, see lib/elo.ts) rather than the self-declared skill_level
// string -- that string is what caused "over-ranked" pairing complaints,
// since it's set once at onboarding and nothing ever corrected it.
function skillLabelForRange(min: number, max: number) {
  const lo = skillLabelForRating(min)
  const hi = skillLabelForRating(max)
  // A game open to every tier reads better as "All levels" than as a range
  // from the bottom of the scale to the top.
  if (lo === 'Beginner' && hi === 'Elite') return 'All levels'
  return lo === hi ? lo : `${lo} – ${hi}`
}

type Fit = ReturnType<typeof levelFit>
const FIT_LABEL = { fits: 'Fits you', above: 'A step up', below: 'Easier game' } as const
const FIT_DOT = { fits: '#22b06c', above: '#fbbf24', below: '#8a94a0' } as const

const TILE = 'linear-gradient(160deg, #3a73dc, #1d3f8d)'
const QUALITY_STYLE: Record<Quality, { bg: string; fg: string }> = {
  even: { bg: 'var(--brand-green-muted)', fg: 'var(--brand-green)' },
  mixed: { bg: 'var(--brand-yellow-muted)', fg: 'var(--brand-yellow)' },
  uneven: { bg: 'var(--brand-crimson-muted)', fg: 'var(--brand-crimson)' },
}
function QualityChip({ quality, title }: { quality: Quality; title?: string }) {
  return (
    <span data-testid="quality" data-quality={quality} title={title} className="text-[11px] font-extrabold px-2.5 py-1 rounded-full whitespace-nowrap shrink-0"
      style={{ background: QUALITY_STYLE[quality].bg, color: QUALITY_STYLE[quality].fg }}>
      {QUALITY_LABEL[quality]}
    </span>
  )
}

const matchesText = (n: number | undefined | null): string | null => {
  if (n === undefined || n === null) return null
  if (n >= RELIABLE_MATCHES) return `${n} matches`
  return n === 0 ? 'New · no matches yet' : `New · ${n} ${n === 1 ? 'match' : 'matches'}`
}

type DetailPlayer = { id: string; name: string; rating: number | null }

// Everyone in a game with their level and how settled it is, and the fairest way
// to split four into teams, so it is clear whether the game will be a close one.
function LevelDetails({ players, counts, youIfJoin }: { players: DetailPlayer[]; counts: Record<string, number> | null; youIfJoin: DetailPlayer | null }) {
  const all = youIfJoin ? [...players, youIfJoin] : players
  const rated = all.filter((p): p is DetailPlayer & { rating: number } => p.rating !== null && Number.isFinite(p.rating))
  const quality = qualityOf(rated.map(p => p.rating))
  const spread = spreadOf(rated.map(p => p.rating))
  const teams = all.length === 4 && rated.length === 4 ? suggestTeams(rated) : null
  return (
    <div className="rounded-[16px] p-3 mt-3" data-testid="level-details" style={{ background: 'var(--bg-raised)' }}>
      {all.map(p => {
        const note = p === youIfJoin ? null : matchesText(counts?.[p.id])
        return (
          <div key={p.id} className="flex items-center justify-between py-1.5 text-xs" style={{ borderTop: '1px solid var(--border)' }}>
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{p === youIfJoin ? 'You, if you join' : p.name}{note && <span style={{ color: 'var(--text-primary)', opacity: 0.8, fontWeight: 500 }}> · {note}</span>}</span>
            <span style={{ color: 'var(--brand-primary-text)', fontWeight: 700 }}>{p.rating !== null && Number.isFinite(p.rating) ? `${levelNumber(p.rating)} · ${skillLabelForRating(p.rating)}` : 'Not rated'}</span>
          </div>
        )
      })}
      {teams && (
        <div className="mt-2.5 pt-2.5" style={{ borderTop: '1px solid var(--border)' }}>
          <div className="text-[11.5px] font-extrabold mb-1.5" style={{ color: 'var(--label-blue, var(--brand-primary-text))' }}>Teams if everyone plays</div>
          <div className="grid grid-cols-2 gap-2">
            {[teams.a, teams.b].map((team, i) => (
              <div key={i} className="rounded-[12px] p-2.5 text-xs" style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>
                <div className="text-[11.5px] font-extrabold" style={{ color: 'var(--label-blue, var(--brand-primary-text))',  }}>Team {i + 1}</div>
                {team.map(p => <div key={p.id} className="flex justify-between mt-1"><span>{p.name}</span><b>{levelNumber(p.rating)}</b></div>)}
                <div className="mt-1.5 pt-1.5 font-bold" style={{ borderTop: '1px solid var(--border)', color: 'var(--brand-primary-text)' }}>Average {(i === 0 ? teams.avgA : teams.avgB).toFixed(2).replace(/0$/, '')}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {quality && spread !== null && (
        <div className="text-[11px] mt-2.5 leading-relaxed font-semibold" style={{ color: 'var(--text-primary)' }}>
          {QUALITY_LABEL[quality]}. The gap between the strongest and weakest player is {spread.toFixed(1)}.{teams ? ' Pairing the strongest with the weakest keeps it close.' : ''}
        </div>
      )}
    </div>
  )
}

// The heads-up before joining a game well outside your level. A warning, not a block.
function JoinWarningDialog({ warning, rating, range, levels, onCloser, onAnyway, onClose }: { warning: JoinWarning; rating: number; range: string; levels: string; onCloser: () => void; onAnyway: () => void; onClose: () => void }) {
  const above = warning.direction === 'above'
  return (
    <Sheet title={above ? 'This game is above your level' : 'This game is below your level'} onClose={onClose} testId="level-warning" stack
      action="Show me closer games" onAction={onCloser} cancelText="Ask to join anyway" onCancel={onAnyway}>
      <div className="grid grid-cols-2 gap-2.5 mt-4">
        {[['This game', levels, range], ['You', levelNumber(rating), skillLabelForRating(rating)]].map(([k, v, w], n) => (
          <div key={k} className="rounded-[18px] px-4 py-3 min-w-0" style={{ background: 'var(--bg-base)', border: '1px solid var(--border)' }}>
            <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{k}</div>
            <div className="text-[25px] font-black leading-tight mt-0.5 whitespace-nowrap" style={{ letterSpacing: '-0.02em', color: n ? 'var(--lime-text)' : 'var(--text-primary)' }}>{v}</div>
            <div className="text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{w}</div>
          </div>
        ))}
      </div>
      <p className="text-[13.5px] mt-3.5 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{above ? 'It may be a tough game, and harder for the others too.' : 'You may find it easy, and the others may find you hard to keep up with.'} You can still ask to join.</p>
    </Sheet>
  )
}

// Module scope, not inside the list: a component defined in a render is a new
// component every render, which remounts it and drops focus on every tap.
function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className="inline-flex items-center text-[13px] font-extrabold px-4 rounded-full whitespace-nowrap"
      style={{ minHeight: 42, ...(on ? LIME_PICKED : { background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' }) }}>
      {children}
    </button>
  )
}

export default function FindGameList({
  matches,
  currentUserId,
  viewerRating,
  homeVenueSlug,
  matchCounts = null,
}: {
  matches: OpenMatch[]
  currentUserId: string
  // The viewer's own skill rating and home club, so the list can say which
  // games suit them. Both can be null (never rated, no home club chosen), and
  // then the matching controls simply aren't offered.
  viewerRating: number | null
  homeVenueSlug: string | null
  // Recorded matches per player, to mark a rating Reliable or New. null = unknown.
  matchCounts?: Record<string, number> | null
}) {
  const supabase = createClient()
  const router = useRouter()
  const [loading, setLoading] = useState<string | null>(null)
  const [fitsOnly, setFitsOnly] = usePlace('fits', false)
  const [myClubOnly, setMyClubOnly] = usePlace('my-club', false)
  const [todayOnly, setTodayOnly] = usePlace('today', false)
  // The game whose level details are open, and a join the player has been warned about.
  const [openDetails, setOpenDetails] = usePlace<string | null>('game', null)
  const [warned, setWarned] = useState<{ match: OpenMatch; warning: JoinWarning } | null>(null)

  // The viewer's clock and calendar, read after mount. This component is
  // rendered on the server first, and the server's idea of "today" is UTC's --
  // up to a day off for anyone in NZ, AU or SA. Working out Today / Tomorrow
  // while rendering would give the server and the browser different answers and
  // a hydration warning; until this is set, days are labelled by their date and
  // nothing is hidden for having started, and then it fills in. Ticks each
  // minute so a game drops off the list when it starts.
  const [clock, setClock] = useState<{ now: number } | null>(null)
  // Tapped one game on Home (?game=<id>): land on that game, lit for a moment, or say it has gone.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('game')
    if (!id) return
    window.history.replaceState(window.history.state, '', window.location.pathname)
    const t = setTimeout(() => {
      const el = document.getElementById(`game-${id}`)
      if (!el) { toast('That game has just filled up. Here are the others.', { id: 'game-gone' }); return }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.classList.add('lit-game'); setTimeout(() => el.classList.remove('lit-game'), 2200)
    }, 250)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    const tick = () => setClock({ now: Date.now() })
    tick()
    const id = setInterval(tick, 60 * 1000)
    return () => clearInterval(id)
  }, [])

  const handleRequest = async (match: OpenMatch) => {
    setLoading(match.id + '-request')

    const { error } = await supabase
      .from('open_match_players')
      .insert({ match_id: match.id, player_id: currentUserId, status: 'pending' })

    if (error) {
      toast.error(error.code === '23505' ? "You've already requested to join!" : 'Could not send request — please try again.')
      setLoading(null)
      return
    }

    toast.success('Request sent! Waiting for the organizer to accept.')

    try {
      await fetch('/api/notify-join-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: match.id }),
      })
    } catch {}

    router.refresh()
    setLoading(null)
  }

  // A game well outside your level gets a heads-up first. It is a warning, never a block.
  const tryJoin = (match: OpenMatch) => {
    const warning = joinWarning(viewerRating, Number(match.skill_min), Number(match.skill_max))
    if (warning) setWarned({ match, warning })
    else handleRequest(match)
  }

  const handleResponse = async (match: OpenMatch, playerId: string, accept: boolean) => {
    setLoading(match.id + '-' + playerId)

    const request = match.open_match_players.find(p => p.player_id === playerId)
    if (!request) {
      toast.error('Request not found')
      setLoading(null)
      return
    }

    if (accept) {
      // accept_match_player re-checks capacity and locks the match row
      // server-side, so two requests accepted at nearly the same moment
      // can't both slip through and overfill the match.
      const { data: accepted, error } = await supabase.rpc('accept_match_player', { p_request_id: request.id })
      if (error) {
        toast.error('Could not accept — please try again.')
        setLoading(null)
        return
      }
      if (!accepted) {
        toast.error('This match just filled up.')
        setLoading(null)
        router.refresh()
        return
      }
    } else {
      const { error } = await supabase
        .from('open_match_players')
        .update({ status: 'declined' })
        .eq('match_id', match.id)
        .eq('player_id', playerId)
      if (error) {
        toast.error('Could not update request')
        setLoading(null)
        return
      }
    }

    toast.success(accept ? 'Player accepted!' : 'Request declined.')

    try {
      await fetch('/api/notify-join-response', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: match.id, playerId }),
      })
    } catch {}

    if (accept) {
      try {
        await fetch('/api/notify-player-joined', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ matchId: match.id, playerId }),
        })
      } catch {}

      const acceptedPlayers = match.open_match_players.filter(p =>
        p.status === 'accepted' || p.player_id === playerId
      )
      if (acceptedPlayers.length >= match.spots_total) {
        // accept_match_player already flipped open_matches to 'full' -- this
        // branch only decides whether to also fire the "match is full" emails.
        try {
          await fetch('/api/notify-match-full', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ matchId: match.id }),
          })
        } catch {}
      }
    }

    router.refresh()
    setLoading(null)
  }

  const handleLeave = async (matchId: string) => {
    setLoading(matchId + '-leave')
    const { error } = await supabase
      .from('open_match_players')
      .delete()
      .eq('match_id', matchId)
      .eq('player_id', currentUserId)

    if (error) {
      toast.error('Could not leave match')
    } else {
      toast.success('Left the match.')
      router.refresh()
    }
    setLoading(null)
  }

  if (matches.length === 0) {
    return (
      <div className="rounded-[22px] p-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-5 text-center sm:text-left" data-testid="open-play-empty"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        <span aria-hidden className="grid place-items-center rounded-[22px] shrink-0" style={{ width: 74, height: 74, background: TILE, color: LIME }}><Glyph name="racket" size={36} /></span>
        <div className="min-w-0">
          <div className="text-[19px] font-black" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>No games to join right now<span style={{ color: 'var(--lime-text)' }}>.</span></div>
          <p className="text-[14px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>Start your own above: pick a time and court, and players at your level fill the empty spots.</p>
        </div>
      </div>
    )
  }

  const fitOf = (m: OpenMatch) => levelFit(viewerRating, Number(m.skill_min), Number(m.skill_max))

  const visible = matches.filter(match => {
    if (clock) {
      // A game that has started is not one anyone can still join. The court's
      // own clock decides, not the visitor's. The exception is a game you are
      // running or playing in, which stays until it ends.
      const tz = timezoneForVenueSlug(match.venue_slug)
      const starts = venueInstant(match.date, match.start_time, tz).getTime()
      const ends = venueInstant(match.date, match.end_time, tz).getTime()
      const mine = (match.open_match_players ?? []).find(p => p.player_id === currentUserId)
      const involved = match.organizer_id === currentUserId || mine?.status === 'accepted'
      if (starts <= clock.now && !(involved && ends > clock.now)) return false
      if (todayOnly && match.date !== venueClock(match.venue_slug, clock.now).date) return false
    }
    if (myClubOnly && match.venue_slug !== homeVenueSlug) return false
    if (fitsOnly && fitOf(match) !== 'fits') return false
    return true
  })

  // Soonest day first; within a day, the games that suit you ahead of the ones
  // that don't, then by start time.
  const ordered = [...visible].sort((a, b) =>
    a.date.localeCompare(b.date)
    || (fitOf(a) === 'fits' ? 0 : 1) - (fitOf(b) === 'fits' ? 0 : 1)
    || a.start_time.localeCompare(b.start_time))

  // The tile has the date; today and tomorrow are said in words as well.
  // By the club's own date, not the phone's: a game at an Auckland club is "today" when it's today in Auckland.
  const near = (m: OpenMatch) => {
    if (!clock) return ''
    const today = venueClock(m.venue_slug, clock.now).date
    return m.date === today ? ' today' : m.date === addDaysStr(today, 1) ? ' tomorrow' : ''
  }

  const ratingOf = (r: unknown): number | null => (r !== null && r !== undefined && Number.isFinite(Number(r)) ? Number(r) : null)
  const detailPlayers = (m: OpenMatch): DetailPlayer[] => (m.open_match_players ?? [])
    .filter(p => p.status === 'accepted')
    .map(p => ({ id: p.player_id, name: p.profiles?.nickname ?? p.profiles?.full_name?.split(' ')[0] ?? 'Player', rating: ratingOf(p.profiles?.skill_rating) }))
  const clearFilters = () => { setFitsOnly(false); setMyClubOnly(false); setTodayOnly(false) }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 id="open-heading" className="text-[17px] font-bold" style={{ color: 'var(--text-primary)', border: 0, padding: 0 }}>Open games</h2>
        <span className="text-[13px] font-bold" style={{ color: 'var(--text-muted)' }} data-testid="open-count">{ordered.length} {ordered.length === 1 ? 'game' : 'games'}</span>
      </div>
      <div className="mt-3 mb-3.5">
        <div className="flex flex-wrap gap-2" data-testid="open-play-filters">
          {viewerRating !== null && <FilterChip on={fitsOnly} onClick={() => setFitsOnly(v => !v)}>Fits my level</FilterChip>}
          {homeVenueSlug && <FilterChip on={myClubOnly} onClick={() => setMyClubOnly(v => !v)}>My club</FilterChip>}
          <FilterChip on={todayOnly} onClick={() => setTodayOnly(v => !v)}>Today</FilterChip>
        </div>
      </div>

      {ordered.length === 0 && (
        <div className="rounded-[22px] text-center py-10 px-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <div className="text-[17px] font-black mb-1" style={{ color: 'var(--text-primary)' }}>No games match those filters</div>
          <div className="text-[13px] mb-4" style={{ color: 'var(--text-muted)' }}>Games that have already started aren&apos;t shown.</div>
          <button type="button" onClick={clearFilters} className="text-[13.5px] font-extrabold px-5 rounded-full" style={{ minHeight: 42, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>Clear filters</button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3" data-list>
            {ordered.map(match => {
              const allPlayers = match.open_match_players ?? []
              const acceptedPlayers = allPlayers.filter(p => p.status === 'accepted')
              const pendingPlayers = allPlayers.filter(p => p.status === 'pending' && p.player_id !== match.organizer_id)
              const spotsLeft = match.spots_total - acceptedPlayers.length
              const isOrganizer = match.organizer_id === currentUserId
              const myEntry = allPlayers.find(p => p.player_id === currentUserId)
              const isFull = spotsLeft <= 0
              const fit = fitOf(match)
              const venue = getVenue(match.venue_slug)
              const canJoinView = !myEntry && !isOrganizer && spotsLeft > 0
              const youIfJoin: DetailPlayer | null = canJoinView && viewerRating !== null ? { id: currentUserId, name: 'You', rating: viewerRating } : null
              const levelPlayers = detailPlayers(match)
              const quality = qualityOf([...levelPlayers.map(p => p.rating).filter((r): r is number => r !== null), ...(youIfJoin ? [viewerRating as number] : [])])

              const open = openDetails === match.id
              const rangeText = skillLabelForRange(match.skill_min, match.skill_max)
              const action = isOrganizer ? null
                : myEntry?.status === 'accepted' ? (
                  <button type="button" className="rounded-full px-4 text-[13px] font-extrabold shrink-0" style={{ minHeight: 38, background: 'transparent', color: '#ff8a8f', border: '1px solid rgba(255,138,143,0.5)' }}
                    disabled={loading === match.id + '-leave'} onClick={() => handleLeave(match.id)}>{loading === match.id + '-leave' ? '…' : 'Leave match'}</button>
                ) : myEntry?.status === 'pending' ? (
                  <span className="rounded-full px-3.5 inline-flex items-center text-[12px] font-extrabold shrink-0" style={{ minHeight: 34, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>Request pending</span>
                ) : (
                  <button type="button" aria-label={isFull ? 'Match full' : 'Request to join'} data-testid="join"
                    className="rounded-full px-5 text-[13.5px] font-black shrink-0 disabled:opacity-50"
                    style={isFull ? { minHeight: 40, background: 'var(--bg-raised)', color: 'var(--text-primary)' } : { minHeight: 42, background: 'var(--brand-primary)', color: '#fff' }}
                    disabled={isFull || loading === match.id + '-request'} onClick={() => tryJoin(match)}>
                    {loading === match.id + '-request' ? '…' : isFull ? 'Full' : 'Join'}
                  </button>
                )

              return (
                <div key={match.id} id={`game-${match.id}`} className="rounded-[20px] p-4 scroll-mt-24" data-testid="open-game" data-fit={fit ?? undefined}
                  style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
                  {/* One line on a computer; on a phone who's in and the button drop to a second line. */}
                  <div className="flex flex-col md:flex-row md:items-center gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <DayTile {...dateTile(match.date)} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[18px] font-black leading-tight" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }} data-testid="game-time">{fmtClock(match.start_time)}{near(match)}</div>
                        <div className="text-[13px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{shortClub(venue.name)} · {isOrganizer ? 'Your game' : rangeText === 'All levels' ? 'All levels' : `Level ${lv(match.skill_min)}–${lv(match.skill_max)}`} · <span className="whitespace-nowrap">{minutesOf(match)} min</span>{match.match_type === 'competitive' ? ' · Competitive' : ''}</div>
                        {match.notes && <div className="text-[13px] font-semibold italic mt-1 truncate" style={{ color: 'var(--text-primary)' }}>&ldquo;{match.notes}&rdquo;</div>}
                      </div>
                    </div>
                    {/* Who is in, the open seats, and the one action (words drop to icons if crowded). */}
                    <FitRow wrap className="flex items-center gap-2.5 md:shrink-0" testId="game-row">
                      <Faces size={32} max={4} open={Math.max(spotsLeft, 0)} people={acceptedPlayers.map(p => ({ id: p.player_id, name: p.profiles?.full_name ?? p.profiles?.nickname ?? 'Player', photo: p.profiles?.avatar_url }))} />
                      <span className="text-[13px] font-extrabold leading-tight md:w-[92px]" style={{ color: 'var(--text-primary)' }}>
                        <span className="block whitespace-nowrap">{isFull ? 'Full' : `${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left`}</span>
                        {fit && !isOrganizer && <span className="flex items-center gap-1.5 mt-1 text-[12px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }} data-testid="fit"><span aria-hidden className="rounded-full" style={{ width: 8, height: 8, background: FIT_DOT[fit] }} />{FIT_LABEL[fit]}</span>}
                      </span>
                      <span className="flex-1 fit-push md:hidden" />
                      {match.booking_id && (isOrganizer || myEntry?.status === 'accepted') && <ChatButton bookingId={match.booking_id} compact minHeight={38} testId="open-game-chat" />}
                      {action}
                    </FitRow>
                  </div>

                  {/* Pending requests: only the organiser sees these, right on the card. */}
                  {isOrganizer && pendingPlayers.length > 0 && (
                    <div className="rounded-[16px] p-3 mt-3" style={{ background: 'var(--bg-raised)' }}>
                      <div className="text-[12.5px] font-extrabold mb-2" style={{ color: 'var(--label-blue, var(--brand-primary-text))' }}>
                        {pendingPlayers.length} pending request{pendingPlayers.length > 1 ? 's' : ''}
                      </div>
                      {pendingPlayers.map(p => (
                        <div key={p.player_id} className="py-1.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[11px] font-extrabold text-white shrink-0" style={{ background: TILE }}>{getInitials(p.profiles?.full_name ?? '?')}</span>
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{p.profiles?.nickname ?? p.profiles?.full_name ?? 'Player'}</div>
                              <div className="text-[11.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>{skillLabelForRating(p.profiles?.skill_rating)}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 mt-2">
                            <button className="rounded-full px-4 text-[13px] font-black" style={{ minHeight: 40, background: LIME, color: '#17240a' }}
                              disabled={loading === match.id + '-' + p.player_id} onClick={() => handleResponse(match, p.player_id, true)}>Accept</button>
                            <button className="text-[13px] font-extrabold px-1" style={{ minHeight: 36, color: '#ff8a8f' }}
                              disabled={loading === match.id + '-' + p.player_id} onClick={() => handleResponse(match, p.player_id, false)}>Decline</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {(levelPlayers.length > 0 || match.booking_id) && (
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between gap-3">
                      {levelPlayers.length > 0 ? <button type="button" aria-expanded={open} aria-label={open ? 'Hide level details' : 'Level details'} onClick={() => setOpenDetails(open ? null : match.id)}
                        className="text-[12.5px] font-extrabold inline-flex items-center gap-1.5 min-h-[40px] -my-2.5 pr-3" style={{ color: 'var(--brand-primary-text)' }}>
                        {open ? 'Hide players and teams' : 'Players and teams'}
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ transform: open ? 'rotate(180deg)' : undefined }}><path d="M6 9l6 6 6-6" /></svg>
                      </button> : <span />}
                      {match.booking_id && !isOrganizer && myEntry?.status !== 'accepted' && spotsLeft > 0 && (
                        <Link href={`/chat/${match.booking_id}`} data-testid="open-game-ask" className="text-[12.5px] font-extrabold inline-flex items-center min-h-[40px] -my-2.5" style={{ color: 'var(--brand-primary-text)' }}>Ask a question ›</Link>
                      )}
                      </div>
                      {open && (
                        <>
                          {quality && <div className="mt-2"><QualityChip quality={quality} title={youIfJoin ? 'With you in it' : undefined} /></div>}
                          {levelPlayers.length > 0 && <LevelDetails players={levelPlayers} counts={matchCounts} youIfJoin={youIfJoin} />}
                                                </>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
      </div>

      {warned && viewerRating !== null && (
        <JoinWarningDialog levels={`${levelNumber(warned.match.skill_min)}–${levelNumber(warned.match.skill_max)}`} warning={warned.warning} rating={viewerRating} range={skillLabelForRange(warned.match.skill_min, warned.match.skill_max)}
          onClose={() => setWarned(null)}
          onCloser={() => { setFitsOnly(true); setWarned(null) }}
          onAnyway={() => { const m = warned.match; setWarned(null); void handleRequest(m) }} />
      )}
    </div>
  )
}
