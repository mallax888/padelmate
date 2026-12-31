// Server-only: "Who won?" (065_checkin_and_results.sql). Everyone in a booked game is known, so its result is a tap: Home
// asks an hour after a game ends, and Record match lists every game from the last month without one. A score typed in by
// hand (087) works the same way. A result only counts once another player in the game taps Yes on their pop-up; No sends
// it back. Points and ratings come from lib/match-record.ts.
import { getVenue } from '@/lib/venues'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { fmtClock } from '@/lib/clock'
import { sendPushToUser } from '@/lib/push'
import { destinationFor } from '@/lib/notify-links'
import { saveMatch, type SetScore } from '@/lib/match-record'
import { recordFromClaim } from '@/lib/leagues-server'

const HOUR = 3600000
export const ASK_AFTER_MS = 1 * HOUR // an hour after the game ends
export const ASK_UNTIL_MS = 48 * HOUR // and for two days after that
export const LIST_DAYS = 30 // Record match goes back this far

export type GamePlayer = { id: string; name: string; /** For their picture: the whole name and the photo. */ full?: string | null; photo?: string | null }
export type GameToRecord = { bookingId: string; when: string; court: string; club: string; /** Who is asking first. Just them when they never said who they were playing with. */ players: GamePlayer[] }
export type ClaimToConfirm = { id: string; by: string; when: string; team1: string[]; team2: string[]; winnerTeam: 1 | 2; score: string }

const nameOf = (p: any) => (p?.nickname || p?.full_name?.split(' ')[0] || 'Player') as string

export async function playersOf(admin: any, bookingIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  if (!bookingIds.length) return out
  const [{ data: bookings }, { data: splits }, { data: joined }] = await Promise.all([
    admin.from('bookings').select('id, user_id').in('id', bookingIds),
    admin.from('booking_splits').select('booking_id, user_id, status').in('booking_id', bookingIds).not('user_id', 'is', null),
    admin.from('open_match_players').select('player_id, open_matches!inner(booking_id)').in('open_matches.booking_id', bookingIds).eq('status', 'accepted'),
  ])
  for (const b of (bookings ?? []) as any[]) out.set(b.id, b.user_id ? [b.user_id] : [])
  for (const s of (splits ?? []) as any[]) {
    if (s.status === 'cancelled' || s.status === 'declined') continue
    const list = out.get(s.booking_id) ?? []
    if (!list.includes(s.user_id)) list.push(s.user_id)
    out.set(s.booking_id, list)
  }
  // Someone who joined through Open play.
  for (const o of (joined ?? []) as any[]) {
    const id = o.open_matches?.booking_id, list = out.get(id) ?? []
    if (id && o.player_id && !list.includes(o.player_id)) { list.push(o.player_id); out.set(id, list) }
  }
  return out
}

async function names(admin: any, ids: string[]): Promise<Map<string, string>> {
  const { data } = ids.length ? await admin.from('profiles').select('id, nickname, full_name').in('id', ids) : { data: [] }
  return new Map(((data ?? []) as any[]).map(p => [p.id as string, nameOf(p)]))
}

async function people(admin: any, ids: string[]): Promise<Map<string, GamePlayer>> {
  const { data } = ids.length ? await admin.from('profiles').select('id, nickname, full_name, avatar_url').in('id', ids) : { data: [] }
  return new Map(((data ?? []) as any[]).map(p => [p.id as string, { id: p.id, name: nameOf(p), full: p.full_name ?? null, photo: p.avatar_url ?? null }]))
}

// "Today, 6:00 pm", "Yesterday, 6:00 pm", then "Mon 28 Dec, 6:00 pm", by the club's own date.
const whenOf = (date: string, start: string, slug: string, nowMs: number) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(slug) }).format(new Date(nowMs))
  const gap = Math.round((Date.parse(today) - Date.parse(date)) / (24 * HOUR))
  const day = gap === 0 ? 'Today' : gap === 1 ? 'Yesterday' : new Date(date + 'T12:00:00Z').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')
  return `${day}, ${fmtClock(String(start).slice(0, 5))}`
}

// The games this player played that still need a result, latest first: over, no match saved, no result waiting or
// confirmed. null until the 065 change has been run.
export async function gamesWithoutResult(admin: any, userId: string, nowMs: number, o: { afterMs: number; untilMs: number; /** Games they tapped Skip on as well. */ skipped?: boolean; /** Just this one, however long ago. */ bookingId?: string }): Promise<GameToRecord[] | null> {
  let ids: string[], from = new Date(nowMs - o.untilMs - 24 * HOUR).toISOString().slice(0, 10)
  if (o.bookingId) { if (!/^[0-9a-f-]{36}$/i.test(o.bookingId)) return []; ids = [o.bookingId]; from = '2000-01-01' }
  else {
    const [{ data: own }, { data: shared }, { data: joined }] = await Promise.all([
      admin.from('bookings').select('id').eq('user_id', userId).eq('status', 'confirmed').gte('date', from),
      admin.from('booking_splits').select('booking_id, bookings!inner(date)').eq('user_id', userId).gte('bookings.date', from),
      admin.from('open_match_players').select('open_matches!inner(booking_id, date)').eq('player_id', userId).eq('status', 'accepted').gte('open_matches.date', from),
    ])
    ids = Array.from(new Set([...((own ?? []) as any[]).map(b => b.id), ...((shared ?? []) as any[]).map(s => s.booking_id), ...((joined ?? []) as any[]).map(m => m.open_matches?.booking_id)].filter(Boolean)))
  }
  if (!ids.length) return []
  const { data: games } = await admin.from('bookings').select('id, date, start_time, end_time, status, no_show_at, courts(name, type, venue_slug)')
    .in('id', ids).eq('status', 'confirmed').gte('date', from)
  const ended = ((games ?? []) as any[]).filter(g => !g.no_show_at && g.courts?.venue_slug && !String(g.courts.type ?? '').startsWith('Lesson')).map(g => {
    const endMs = venueInstant(g.date, String(g.end_time).slice(0, 8), timezoneForVenueSlug(g.courts.venue_slug)).getTime()
    return { g, endMs }
  }).filter(x => nowMs - x.endMs >= o.afterMs && (o.bookingId || nowMs - x.endMs <= o.untilMs)).sort((a, b) => b.endMs - a.endMs)
  if (!ended.length) return []
  const candidate = ended.map(x => x.g.id)
  const [{ data: done }, { data: claims, error: claimsError }, { data: skips }, players] = await Promise.all([
    admin.from('matches').select('booking_id').in('booking_id', candidate),
    admin.from('result_claims').select('booking_id').in('booking_id', candidate).in('status', ['waiting', 'confirmed']),
    o.skipped ? Promise.resolve({ data: [] }) : admin.from('result_skips').select('booking_id').eq('user_id', userId).in('booking_id', candidate),
    playersOf(admin, candidate),
  ])
  if (claimsError) return null
  const closed = new Set([...(done ?? []), ...(claims ?? []), ...(skips ?? [])].map((r: any) => r.booking_id))
  const left = ended.filter(x => !closed.has(x.g.id) && players.get(x.g.id)?.includes(userId))
  const who = await people(admin, Array.from(new Set(left.flatMap(x => players.get(x.g.id)!))))
  return left.map(({ g }) => ({
    bookingId: g.id, when: whenOf(g.date, g.start_time, g.courts.venue_slug, nowMs), court: g.courts.name, club: getVenue(g.courts.venue_slug).name,
    // The player asking first, so their side is the first one shown.
    players: [userId, ...players.get(g.id)!.filter(id => id !== userId)].slice(0, 4).map(id => ({ ...(who.get(id) ?? { id, name: 'Player' }), ...(id === userId ? { name: 'You' } : {}) })),
  }))
}

// Home: the latest game they haven't skipped, from an hour after it ends and for two days.
export async function gameToRecord(admin: any, userId: string, nowMs = Date.now()): Promise<GameToRecord | null> {
  const list = await gamesWithoutResult(admin, userId, nowMs, { afterMs: ASK_AFTER_MS, untilMs: ASK_UNTIL_MS })
  return list?.find(g => g.players.length >= 2) ?? null
}
// Record match: every one from the last month, as soon as it's over.
export const gamesToRecord = (admin: any, userId: string, nowMs = Date.now()) => gamesWithoutResult(admin, userId, nowMs, { afterMs: 0, untilMs: LIST_DAYS * 24 * HOUR, skipped: true })
export const oneGame = async (admin: any, userId: string, bookingId: string, nowMs = Date.now()): Promise<GameToRecord | null> => (await gamesWithoutResult(admin, userId, nowMs, { afterMs: 0, untilMs: 0, skipped: true, bookingId }))?.[0] ?? null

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
    id: c.id, by: nm.get(c.claimed_by) ?? 'A player', when: c.bookings ? `${c.bookings.courts?.name ?? 'Court'}, ${fmtClock(String(c.bookings.start_time ?? '00:00').slice(0, 5))}` : 'a game you played',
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

async function tellResult(admin: any, userId: string, type: string, title: string, message: string) {
  await admin.from('notifications').insert({ user_id: userId, type, message: message.slice(0, 500) })
  await sendPushToUser(admin, userId, { title, body: message, url: destinationFor(type) }).catch(() => null)
}

type Saved = { ok: true } | { ok: false; status: number; error: string; /** The 087 change hasn't been run. */ needsUpdate?: boolean }
type Sides = { ok: true; team1: string[]; team2: string[]; all: string[]; sets: SetScore[]; winner: 1 | 2 } | { ok: false; status: number; error: string }
const no = (status: number, error: string) => ({ ok: false as const, status, error })

// One or two a side, the sender among them, and a score that agrees with who won.
function readResult(userId: string, b: any): Sides {
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((i: unknown) => typeof i === 'string' && i) as string[] : [])
  const team1 = ids(b?.team1), team2 = ids(b?.team2), all = [...team1, ...team2]
  if (!team1.length || !team2.length || team1.length > 2 || team2.length > 2 || new Set(all).size !== all.length || !all.includes(userId)) return no(400, 'Pick who was on each side.')
  if (b.winnerTeam !== 1 && b.winnerTeam !== 2) return no(400, 'Tap the side that won.')
  const sets = cleanSets(b.sets ?? [])
  if (!sets) return no(400, 'Check the score: games from 0 to 7, no draws.')
  if (sets.length) {
    const won = sets.filter(s => (b.winnerTeam === 1 ? s.t1 > s.t2 : s.t2 > s.t1)).length
    if (won * 2 <= sets.length) return no(400, "The score says the other side won. Check who's ticked.")
  }
  return { ok: true, team1, team2, all, sets, winner: b.winnerTeam }
}

async function askTheOthers(admin: any, userId: string, r: Extract<Sides, { ok: true }>) {
  const winners = r.winner === 1 ? r.team1 : r.team2, nm = await names(admin, r.all)
  const score = r.sets.length ? ` (${r.sets.map(s => `${s.t1}-${s.t2}`).join(' ')})` : ''
  for (const id of r.all.filter(x => x !== userId)) {
    await tellResult(admin, id, 'result_confirm', 'Is this result right?', `${nm.get(userId) ?? 'A player'} says ${winners.map(w => (w === id ? 'you' : nm.get(w) ?? 'Player')).join(' & ')} won${score}. Tap to say yes or no.`)
  }
}

// "Save result": checked against who really played, then waits for another player's Yes.
export async function createClaim(admin: any, userId: string, b: any, nowMs = Date.now()): Promise<Saved> {
  const game = typeof b?.bookingId === 'string' ? await oneGame(admin, userId, b.bookingId, nowMs) : null
  if (!game) return no(409, 'That game has already been sorted. Refresh the page.')
  const r = readResult(userId, b)
  if (r.ok === false) return r
  const played = new Set(game.players.map(p => p.id))
  if (!r.all.every(id => played.has(id))) return no(400, 'Pick who was on each side.')
  const { data: claim, error } = await admin.from('result_claims').insert({ booking_id: game.bookingId, team1: r.team1, team2: r.team2, sets: r.sets, winner_team: r.winner, claimed_by: userId }).select('id').single()
  if (error || !claim) return error?.code === '23505' ? no(409, 'Someone else has just sent this result.') : /result_claims/.test(String(error?.message)) ? no(503, "Results aren't switched on yet. Run the 065 database change.") : no(409, 'Could not save the result. Please try again.')
  await askTheOthers(admin, userId, r)
  return { ok: true }
}

// A score typed in by hand: a game that wasn't booked here, or one where someone else played (its booking comes along, so
// it's marked as sorted). It waits for a Yes just the same.
export async function createHandClaim(admin: any, userId: string, b: any, nowMs = Date.now()): Promise<Saved> {
  const r = readResult(userId, b)
  if (r.ok === false) return r
  const { data: real } = await admin.from('profiles').select('id, deleted_at').in('id', r.all)
  if (((real ?? []) as any[]).filter(p => !p.deleted_at).length !== r.all.length) return no(400, 'Pick who was on each side.')
  const bookingId = typeof b.bookingId === 'string' ? b.bookingId : null
  if (bookingId && !(await oneGame(admin, userId, bookingId, nowMs))) return no(409, 'That game already has a result.')
  const key = typeof b.idempotencyKey === 'string' ? b.idempotencyKey.slice(0, 80) : null
  const { error } = await admin.from('result_claims').insert({
    booking_id: bookingId, team1: r.team1, team2: r.team2, sets: r.sets, winner_team: r.winner, claimed_by: userId,
    notes: typeof b.notes === 'string' ? b.notes.trim().slice(0, 200) || null : null, client_key: key,
  })
  if (error?.code === '23505') return /client_key/.test(String(error.message)) ? { ok: true } : no(409, 'Someone else has just sent this result.')
  if (error) return { ...no(500, 'Could not save the result. Please try again.'), needsUpdate: error.code === '23502' || /client_key|notes|column|schema cache/i.test(String(error.message)) }
  await askTheOthers(admin, userId, r)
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
    const playedAt = slug && c.bookings ? venueInstant(c.bookings.date, String(c.bookings.end_time).slice(0, 8), timezoneForVenueSlug(slug)).toISOString() : c.created_at
    const r = await saveMatch(admin, { team1: c.team1, team2: c.team2, sets: c.sets ?? [], winnerTeam: c.winner_team, recordedBy: c.claimed_by, bookingId: c.booking_id, venueSlug: slug, idempotencyKey: `claim:${c.id}`, playedAt, notes: c.notes ?? null })
    if (!r.ok) {
      await admin.from('result_claims').update({ status: 'waiting', decided_by: null, decided_at: null }).eq('id', claimId)
      return { ok: false, status: 500, error: 'Could not save the result. Please try again.' }
    }
    if (r.matchId) await admin.from('result_claims').update({ match_id: r.matchId }).eq('id', claimId)
    // A league match: the table updates too.
    await recordFromClaim(admin, c.booking_id, c.team1, c.team2, c.winner_team)
    await tellResult(admin, c.claimed_by, 'result_confirmed', 'Result confirmed', `${nm.get(userId) ?? 'A player'} confirmed the result. Rankings are updated.`)
  } else {
    await tellResult(admin, c.claimed_by, 'result_rejected', 'Result not confirmed', `${nm.get(userId) ?? 'A player'} says that result isn't right. Check together and send it again from Record match.`)
  }
  return { ok: true }
}

// "Skip": this player isn't asked about this game again. null = not a game they're in.
export async function skipGame(admin: any, userId: string, bookingId: string): Promise<boolean | null> {
  if (!/^[0-9a-f-]{36}$/i.test(bookingId) || !(await playersOf(admin, [bookingId])).get(bookingId)?.includes(userId)) return null
  const { error } = await admin.from('result_skips').insert({ user_id: userId, booking_id: bookingId })
  return !error || error.code === '23505'
}
