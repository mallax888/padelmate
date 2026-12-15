// Server-only: "Who won?" on a player's Home (065_checkin_and_results.sql). An hour after a game ends, Home asks one of
// its players who won. The result only counts once another player in the game taps Yes on their pop-up; No sends it
// back. Points and ratings come from lib/match-record.ts, exactly as Record match gives them.
import { getVenue } from '@/lib/venues'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { fmtClock } from '@/lib/clock'
import { sendPushToUser } from '@/lib/push'
import { saveMatch, type SetScore } from '@/lib/match-record'
import { recordFromClaim } from '@/lib/leagues-server'

const HOUR = 3600000
export const ASK_AFTER_MS = 1 * HOUR // an hour after the game ends
export const ASK_UNTIL_MS = 48 * HOUR // and for two days after that

export type GamePlayer = { id: string; name: string }
export type GameToRecord = { bookingId: string; when: string; court: string; club: string; players: GamePlayer[] }
export type ClaimToConfirm = { id: string; by: string; when: string; team1: string[]; team2: string[]; winnerTeam: 1 | 2; score: string }

const nameOf = (p: any) => (p?.nickname || p?.full_name?.split(' ')[0] || 'Player') as string
const dayWord = (endMs: number, nowMs: number) => (nowMs - endMs < 12 * HOUR ? 'Today' : 'Yesterday')

async function playersOf(admin: any, bookingIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (!bookingIds.length) return out
  const [{ data: bookings }, { data: splits }] = await Promise.all([
    admin.from('bookings').select('id, user_id').in('id', bookingIds),
    admin.from('booking_splits').select('booking_id, user_id, status').in('booking_id', bookingIds).not('user_id', 'is', null),
  ])
  for (const b of (bookings ?? []) as any[]) out.set(b.id, b.user_id ? [b.user_id] : [])
  for (const s of (splits ?? []) as any[]) {
    if (s.status === 'cancelled' || s.status === 'declined') continue
    const list = out.get(s.booking_id) ?? []
    if (!list.includes(s.user_id)) list.push(s.user_id)
    out.set(s.booking_id, list)
  }
  return out
}

async function names(admin: any, ids: string[]): Promise<Map<string, string>> {
  const { data } = ids.length ? await admin.from('profiles').select('id, nickname, full_name').in('id', ids) : { data: [] }
  return new Map(((data ?? []) as any[]).map(p => [p.id as string, nameOf(p)]))
}

// The most recent game this player played that still needs a result: ended 1 to 48 hours ago, two or more players,
// no match saved for it, no result waiting or confirmed, and they haven't tapped Skip.
export async function gameToRecord(admin: any, userId: string, nowMs = Date.now()): Promise<GameToRecord | null> {
  const from = new Date(nowMs - ASK_UNTIL_MS - 24 * HOUR).toISOString().slice(0, 10)
  const [{ data: own }, { data: joined }] = await Promise.all([
    admin.from('bookings').select('id').eq('user_id', userId).gte('date', from),
    admin.from('booking_splits').select('booking_id').eq('user_id', userId),
  ])
  const ids = Array.from(new Set([...((own ?? []) as any[]).map(b => b.id), ...((joined ?? []) as any[]).map(s => s.booking_id)]))
  if (!ids.length) return null
  const { data: games } = await admin.from('bookings').select('id, date, start_time, end_time, status, no_show_at, courts(name, venue_slug)')
    .in('id', ids).eq('status', 'confirmed').gte('date', from)
  const ended = ((games ?? []) as any[]).filter(g => !g.no_show_at && g.courts?.venue_slug).map(g => {
    const endMs = venueInstant(g.date, String(g.end_time).slice(0, 8), timezoneForVenueSlug(g.courts.venue_slug)).getTime()
    return { g, endMs }
  }).filter(x => nowMs - x.endMs >= ASK_AFTER_MS && nowMs - x.endMs <= ASK_UNTIL_MS).sort((a, b) => b.endMs - a.endMs)
  if (!ended.length) return null
  const candidate = ended.map(x => x.g.id)
  const [{ data: done }, { data: claims, error: claimsError }, { data: skips }, players] = await Promise.all([
    admin.from('matches').select('booking_id').in('booking_id', candidate),
    admin.from('result_claims').select('booking_id').in('booking_id', candidate).in('status', ['waiting', 'confirmed']),
    admin.from('result_skips').select('booking_id').eq('user_id', userId).in('booking_id', candidate),
    playersOf(admin, candidate),
  ])
  if (claimsError) return null // the 065 change hasn't been run yet: no card until results can be saved
  const closed = new Set([...(done ?? []), ...(claims ?? []), ...(skips ?? [])].map((r: any) => r.booking_id))
  const pick = ended.find(x => !closed.has(x.g.id) && (players.get(x.g.id)?.length ?? 0) >= 2)
  if (!pick) return null
  const ids2 = players.get(pick.g.id)!
  const nm = await names(admin, ids2)
  // The player asking first, so their side is the first one shown.
  const ordered = [userId, ...ids2.filter(id => id !== userId)].filter(id => ids2.includes(id))
  return {
    bookingId: pick.g.id, when: `${dayWord(pick.endMs, nowMs)}, ${fmtClock(String(pick.g.start_time).slice(0, 5))}`,
    court: pick.g.courts.name, club: getVenue(pick.g.courts.venue_slug).name,
    players: ordered.map(id => ({ id, name: id === userId ? 'You' : nm.get(id) ?? 'Player' })),
  }
}

// A result another player in the game sent, waiting for this player's Yes or No.
export async function claimToConfirm(admin: any, userId: string): Promise<ClaimToConfirm | null> {
  const { data, error } = await admin.from('result_claims').select('id, booking_id, team1, team2, sets, winner_team, claimed_by, created_at, bookings(date, start_time, courts(name))')
    .eq('status', 'waiting').neq('claimed_by', userId).or(`team1.cs.{${userId}},team2.cs.{${userId}}`).order('created_at').limit(1)
  if (error || !data?.length) return null
  const c = data[0] as any
  const nm = await names(admin, [...c.team1, ...c.team2, c.claimed_by])
  const side = (t: string[]) => t.map(id => (id === userId ? 'You' : nm.get(id) ?? 'Player')).join(' & ')
  const sets = (c.sets ?? []) as SetScore[]
  return {
    id: c.id, by: nm.get(c.claimed_by) ?? 'A player', when: `${c.bookings?.courts?.name ?? 'Court'}, ${fmtClock(String(c.bookings?.start_time ?? '00:00').slice(0, 5))}`,
    team1: [side(c.team1)], team2: [side(c.team2)], winnerTeam: c.winner_team, score: sets.map(s => `${s.t1}-${s.t2}`).join(' '),
  }
}

const cleanSets = (raw: unknown): SetScore[] | null => {
  if (!Array.isArray(raw) || raw.length > 5) return null
  const out: SetScore[] = []
  for (const s of raw) {
    const t1 = Number((s as any)?.t1), t2 = Number((s as any)?.t2)
    if (!Number.isInteger(t1) || !Number.isInteger(t2) || t1 < 0 || t2 < 0 || t1 > 7 || t2 > 7 || t1 === t2) return null
    out.push({ t1, t2 })
  }
  return out
}

async function tell(admin: any, userId: string, type: string, title: string, message: string) {
  await admin.from('notifications').insert({ user_id: userId, type, message: message.slice(0, 500) })
  await sendPushToUser(admin, userId, { title, body: message, url: '/home' }).catch(() => null)
}

// "Save result": checked against who really played, then waits for another player's Yes.
export async function createClaim(admin: any, userId: string, b: any, nowMs = Date.now()): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const game = await gameToRecord(admin, userId, nowMs)
  if (!game || game.bookingId !== b?.bookingId) return { ok: false, status: 409, error: 'That game has already been sorted. Refresh the page.' }
  const played = new Set(game.players.map(p => p.id))
  const team1 = Array.isArray(b.team1) ? b.team1.filter((x: unknown) => typeof x === 'string') as string[] : []
  const team2 = Array.isArray(b.team2) ? b.team2.filter((x: unknown) => typeof x === 'string') as string[] : []
  const all = [...team1, ...team2]
  if (!team1.length || !team2.length || team1.length > 2 || team2.length > 2 || new Set(all).size !== all.length || !all.every(id => played.has(id)) || !all.includes(userId))
    return { ok: false, status: 400, error: 'Pick who was on each side.' }
  if (b.winnerTeam !== 1 && b.winnerTeam !== 2) return { ok: false, status: 400, error: 'Tap the side that won.' }
  const sets = cleanSets(b.sets ?? [])
  if (!sets) return { ok: false, status: 400, error: 'Check the score: games from 0 to 7, no draws.' }
  if (sets.length) {
    const won = sets.filter(s => (b.winnerTeam === 1 ? s.t1 > s.t2 : s.t2 > s.t1)).length
    if (won * 2 <= sets.length) return { ok: false, status: 400, error: "The score says the other side won. Check who's ticked." }
  }
  const { data: claim, error } = await admin.from('result_claims').insert({ booking_id: game.bookingId, team1, team2, sets, winner_team: b.winnerTeam, claimed_by: userId }).select('id').single()
  if (error || !claim) return { ok: false, status: /result_claims/.test(String(error?.message)) && error?.code !== '23505' ? 503 : 409, error: error?.code === '23505' ? 'Someone else has just sent this result.' : "Results aren't switched on yet. Run the 065 database change first." }
  const nm = await names(admin, [userId])
  const winners = (b.winnerTeam === 1 ? team1 : team2)
  const others = all.filter(id => id !== userId)
  const wn = await names(admin, winners)
  const score = sets.length ? ` (${sets.map(s => `${s.t1}-${s.t2}`).join(' ')})` : ''
  for (const id of others) {
    await tell(admin, id, 'result_confirm', 'Is this result right?', `${nm.get(userId) ?? 'A player'} says ${winners.map(w => (w === id ? 'you' : wn.get(w) ?? 'Player')).join(' & ')} won${score}. Tap to say yes or no.`)
  }
  return { ok: true }
}

// Yes: the match is saved and points given, once. No: it goes back to be sent again.
export async function decideClaim(admin: any, userId: string, claimId: string, yes: boolean): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const { data: c } = await admin.from('result_claims').select('*, bookings(date, end_time, courts(venue_slug))').eq('id', claimId).maybeSingle()
  if (!c || c.claimed_by === userId || ![...c.team1, ...c.team2].includes(userId)) return { ok: false, status: 404, error: "We couldn't find that result." }
  // Claim it first, so two Yes taps at once can't give points twice.
  const { data: won } = await admin.from('result_claims').update({ status: yes ? 'confirmed' : 'rejected', decided_by: userId, decided_at: new Date().toISOString() })
    .eq('id', claimId).eq('status', 'waiting').select('id')
  if (!won?.length) return { ok: false, status: 409, error: 'Someone has already answered this one.' }
  const nm = await names(admin, [userId])
  if (yes) {
    const slug = c.bookings?.courts?.venue_slug ?? null
    const playedAt = slug && c.bookings ? venueInstant(c.bookings.date, String(c.bookings.end_time).slice(0, 8), timezoneForVenueSlug(slug)).toISOString() : undefined
    const r = await saveMatch(admin, { team1: c.team1, team2: c.team2, sets: c.sets ?? [], winnerTeam: c.winner_team, recordedBy: c.claimed_by, bookingId: c.booking_id, venueSlug: slug, idempotencyKey: `claim:${c.id}`, playedAt })
    if (!r.ok) {
      await admin.from('result_claims').update({ status: 'waiting', decided_by: null, decided_at: null }).eq('id', claimId)
      return { ok: false, status: 500, error: 'Could not save the result. Please try again.' }
    }
    if (r.matchId) await admin.from('result_claims').update({ match_id: r.matchId }).eq('id', claimId)
    // A league match: the table updates too.
    await recordFromClaim(admin, c.booking_id, c.team1, c.team2, c.winner_team)
    await tell(admin, c.claimed_by, 'result_confirmed', 'Result confirmed', `${nm.get(userId) ?? 'A player'} confirmed the result. Rankings are updated.`)
  } else {
    await tell(admin, c.claimed_by, 'result_rejected', 'Result not confirmed', `${nm.get(userId) ?? 'A player'} says that result isn't right. Check together and send it again from Home.`)
  }
  return { ok: true }
}

// "Skip": this player isn't asked about this game again.
export async function skipGame(admin: any, userId: string, bookingId: string): Promise<boolean> {
  const { error } = await admin.from('result_skips').insert({ user_id: userId, booking_id: bookingId })
  return !error || error.code === '23505'
}
