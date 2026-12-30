// Server-only: live scoring for Americano and Mexicano. The live state (leaderboard, courts, running scores) is
// public to anyone with the tournament link, like the share page: first names and last initials, and scores only.
import { courtNamesFor } from '@/lib/tournament-courts'
import { getVenue } from '@/lib/venues'
import { publicName } from '@/lib/share-card'
import { playerName } from '@/lib/tournament-view'
import { isRotationFormat } from '@/lib/tournament-formats'
import { canManage, type Caller } from '@/lib/tournament-server'
import { standings, validScore, type LMatch, type LRow, type Score } from '@/lib/americano-live'

export type LiveCourt = {
  matchId: string; court: string; round: number
  t1: [string, string]; t2: [string, string]; f1: [string, string]; f2: [string, string]
  score: Score; done: boolean; version: number; started: boolean
  ids: string[] // the four tournament player rows on this court
}
export type LiveState = {
  id: string; name: string; club: string; status: string; round: number; totalRounds: number; target: number
  scoring: 'tap' | 'voice' | 'both'; rotation: boolean; liveReady: boolean
  rows: LRow[]; courts: LiveCourt[]; sitting: string[]; firstNames: Record<string, string>
  rounds: { round: number; matches: { matchId: string; court: string; t1: [string, string]; t2: [string, string]; a: number | null; b: number | null; done: boolean; ids: string[] }[] }[]
  mine: string[] // tournament player rows that belong to the viewer (filled in by the API when signed in)
  venueSlug: string
  manage: boolean // the viewer runs this club (filled in by the API)
}

const first = (n: string) => n.split(' ')[0]

export async function loadLive(admin: any, id: string, viewerId?: string | null): Promise<LiveState | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null
  const { data: t } = await admin.from('tournaments').select('*').eq('id', id).maybeSingle()
  if (!t) return null
  const [{ data: ps }, { data: ms }] = await Promise.all([
    admin.from('tournament_players').select('*, profiles(full_name, nickname)').eq('tournament_id', id),
    admin.from('tournament_matches').select('*').eq('tournament_id', id).order('round_number').order('match_number', { ascending: true, nullsFirst: true }),
  ])
  const players = (ps ?? []) as any[]
  const matches = (ms ?? []) as any[]
  const name = new Map<string, string>(players.map(p => [p.id, publicName(playerName(p))]))
  const nm = (x: string) => name.get(x) ?? 'Player'
  const venue = getVenue(t.venue_slug)
  const names = await courtNamesFor(admin, t.venue_slug), courtName = (cid: string) => names[cid] ?? 'Court'
  const liveReady = matches.length === 0 || 'live_version' in matches[0]
  const lms: LMatch[] = matches.map(m => ({ round: m.round_number, done: m.status === 'completed', a: m.team1_score, b: m.team2_score, t1: [m.team1_player1_id, m.team1_player2_id], t2: [m.team2_player1_id, m.team2_player2_id] }))
  const rows = standings(players.map(p => ({ id: p.id, name: nm(p.id) })), lms)
  const current = matches.filter(m => m.round_number === t.current_round)
  const playing = new Set(current.flatMap(m => [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id]))
  const courts: LiveCourt[] = current.map(m => {
    const done = m.status === 'completed'
    const score = done ? { a: m.team1_score ?? 0, b: m.team2_score ?? 0 } : { a: m.live_team1 ?? 0, b: m.live_team2 ?? 0 }
    const t1: [string, string] = [nm(m.team1_player1_id), nm(m.team1_player2_id)], t2: [string, string] = [nm(m.team2_player1_id), nm(m.team2_player2_id)]
    return { matchId: m.id, court: courtName(m.court_id), round: m.round_number, t1, t2, f1: [first(t1[0]), first(t1[1])], f2: [first(t2[0]), first(t2[1])], score, done, version: m.live_version ?? 0, started: done || m.live_team1 != null, ids: [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id] }
  })
  const rounds = Array.from(new Set(matches.map(m => m.round_number))).sort((a, b) => b - a).map(r => ({
    round: r, matches: matches.filter(m => m.round_number === r).map(m => ({ matchId: m.id as string, done: m.status === 'completed', court: courtName(m.court_id), t1: [nm(m.team1_player1_id), nm(m.team1_player2_id)] as [string, string], t2: [nm(m.team2_player1_id), nm(m.team2_player2_id)] as [string, string], a: m.team1_score, b: m.team2_score, ids: [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id] as string[] })),
  }))
  return {
    id: t.id, name: t.name, club: venue?.name ?? 'PadelTech', status: t.status, round: t.current_round, totalRounds: t.total_rounds, target: t.points_to_win,
    scoring: (t.settings?.scoring as any) ?? 'tap', rotation: isRotationFormat(t.format), liveReady,
    rows, courts, sitting: t.current_round > 0 ? players.filter(p => !playing.has(p.id)).map(p => nm(p.id)) : [],
    firstNames: Object.fromEntries(players.map(p => [p.id, first(nm(p.id))])), rounds,
    mine: viewerId ? players.filter(p => p.player_id === viewerId).map(p => p.id) : [],
    venueSlug: t.venue_slug, manage: false,
  }
}

type Fail = { error: string; status: number }
// One point (or a spoken score) from the court's scoring phone. The version stops two phones overwriting each other.
export async function setLiveScore(admin: any, caller: Caller, input: { matchId: string; a: number; b: number; version: number }): Promise<{ ok: true; version: number; score: Score } | Fail & { score?: Score; version?: number }> {
  const { matchId, a, b, version } = input
  const { data: m, error } = await admin.from('tournament_matches').select('*').eq('id', matchId).maybeSingle()
  if (error || !m) return { error: 'Match not found.', status: 404 }
  if (!('live_version' in m)) return { error: "Live scoring isn't switched on yet. Run the 074 database change first.", status: 503 }
  const { data: t } = await admin.from('tournaments').select('*').eq('id', m.tournament_id).maybeSingle()
  if (!t || !isRotationFormat(t.format)) return { error: 'Live scoring is for Americano and Mexicano.', status: 400 }
  if (t.status === 'completed') return { error: 'This tournament is finished.', status: 409 }
  if (m.status === 'completed') return { error: 'This match already has a score.', status: 409 }
  const { data: rows } = await admin.from('tournament_players').select('id, player_id').in('id', [m.team1_player1_id, m.team1_player2_id, m.team2_player1_id, m.team2_player2_id])
  const playing = ((rows ?? []) as any[]).some(r => r.player_id === caller.id)
  if (!playing && !canManage(caller, t)) return { error: 'Only the players on this court, or the club team, can keep the score.', status: 403 }
  const score = { a, b }
  if (!validScore(score, t.points_to_win)) return { error: `A match is ${t.points_to_win} points in total.`, status: 400 }
  const { data: saved } = await admin.from('tournament_matches')
    .update({ live_team1: a, live_team2: b, live_version: version + 1, live_by: caller.id, live_at: new Date().toISOString() })
    .eq('id', matchId).eq('status', 'pending').eq('live_version', version).select('live_version')
  if (!saved?.length) {
    const { data: now } = await admin.from('tournament_matches').select('live_team1, live_team2, live_version').eq('id', matchId).maybeSingle()
    return { error: 'Someone else just changed this score.', status: 409, score: { a: now?.live_team1 ?? 0, b: now?.live_team2 ?? 0 }, version: now?.live_version ?? 0 }
  }
  return { ok: true, version: saved[0].live_version, score }
}
