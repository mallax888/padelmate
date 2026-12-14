// Server-only: saving a played match and giving out its ranking points and rating changes. Used by Record match and
// by "Who won?" once another player confirms the result (lib/results-server.ts).
import { average, ratingDelta } from '@/lib/elo'

export const POINTS = { win: 10, loss: 2, win_bonus: 5 }
export type SetScore = { t1: number; t2: number }

export async function saveMatch(admin: any, m: {
  team1: string[]; team2: string[]; sets: SetScore[]; winnerTeam: 1 | 2; recordedBy: string
  notes?: string | null; idempotencyKey?: string | null; bookingId?: string | null; venueSlug?: string | null; playedAt?: string
}): Promise<{ ok: true; matchId: string | null; duplicate: boolean } | { ok: false }> {
  const [t1p1, t1p2] = m.team1, [t2p1, t2p2] = m.team2
  const w1 = m.sets.filter(s => s.t1 > s.t2).length
  const w2 = m.sets.filter(s => s.t2 > s.t1).length
  // idempotency_key is unique, so a double-submit (double click bypassing the disabled state, or a retried request) is
  // ignored by the DB instead of inserting the match -- and awarding points -- twice.
  const { data: rows, error } = await admin.from('matches').upsert({
    player1_id: t1p1, player2_id: t2p1, winner_id: m.winnerTeam === 1 ? t1p1 : t2p1,
    team1_player1_id: t1p1 || null, team1_player2_id: t1p2 || null, team2_player1_id: t2p1 || null, team2_player2_id: t2p2 || null,
    team1_sets: w1, team2_sets: w2, winner_team: m.winnerTeam, score: m.sets.map(s => `${s.t1}-${s.t2}`).join(' '),
    notes: m.notes || null, recorded_by: m.recordedBy, played_at: m.playedAt ?? new Date().toISOString(),
    idempotency_key: m.idempotencyKey ?? null, booking_id: m.bookingId ?? null, venue_slug: m.venueSlug ?? null,
  }, { onConflict: 'idempotency_key', ignoreDuplicates: true }).select('id')
  if (error) { console.error('Record match insert error:', error); return { ok: false } }
  // Already recorded by an earlier delivery of this exact submission: success, without re-applying points.
  if (m.idempotencyKey && (!rows || rows.length === 0)) return { ok: true, matchId: null, duplicate: true }

  const winBonus = m.sets.length === 2 ? POINTS.win_bonus : 0
  const winners = (m.winnerTeam === 1 ? m.team1 : m.team2).filter(Boolean)
  const losers = (m.winnerTeam === 1 ? m.team2 : m.team1).filter(Boolean)
  // Atomic DB-side increments, not select-then-update -- two matches recorded close together for the same player
  // would otherwise race and one increment could get silently lost.
  for (const id of winners) await admin.rpc('record_match_result', { p_user_id: id, p_win: true, p_points: POINTS.win + winBonus })
  for (const id of losers) await admin.rpc('record_match_result', { p_user_id: id, p_win: false, p_points: POINTS.loss })

  // Elo-style skill_rating adjustment: each side's rating is the average of its players (a solo player is a team of
  // one); the resulting change is applied equally to both players on that side.
  const players = [...m.team1, ...m.team2].filter(Boolean)
  const { data: ratingRows } = await admin.from('profiles').select('id, skill_rating').in('id', players)
  const ratingById: Record<string, number> = {}
  for (const row of ratingRows ?? []) ratingById[row.id] = row.skill_rating ?? 1.0
  const winnerRating = average(winners.map(id => ratingById[id] ?? 1.0))
  const loserRating = average(losers.map(id => ratingById[id] ?? 1.0))
  const winnerDelta = ratingDelta(winnerRating, loserRating, true)
  const loserDelta = ratingDelta(loserRating, winnerRating, false)
  for (const id of winners) await admin.rpc('apply_skill_rating_delta', { p_user_id: id, p_delta: winnerDelta })
  for (const id of losers) await admin.rpc('apply_skill_rating_delta', { p_user_id: id, p_delta: loserDelta })
  return { ok: true, matchId: rows?.[0]?.id ?? null, duplicate: false }
}
