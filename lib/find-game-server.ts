// Games the app found for four players (Find me a game). Looking for new ones is switched off: Play lists the open games
// instead. A game already found carries on as it was: it's a normal split booking, "Game on" once all four have paid, and
// called off with every share refunded if someone can't make it or the hold runs out.
import { getVenue } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { fmtClock } from '@/lib/clock'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'
import { toCents } from '@/lib/pricing'
import { sendPushToUser } from '@/lib/push'
import { postUpdate } from '@/lib/chat-server'
import { applyCancellationRefund } from '@/lib/cancellation'
import { PLAYERS, type Kind } from '@/lib/find-game'

type Fail = { error: string; status: number }
const fail = (status: number, error: string): Fail => ({ error, status })
const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const shortDay = (date: string, today: string) => date === today ? 'Today' : date === addDays(today, 1) ? 'Tomorrow'
  : new Date(`${date}T12:00:00Z`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const clubShort = (slug: string) => { try { return getVenue(slug).name.replace(/^Pacific Padel /, '') } catch { return slug } }
const first = (p: any) => String(p?.nickname ?? p?.full_name ?? 'A player').split(' ')[0]
const matchType = (id: string) => `game:${id}`

async function tell(admin: any, userIds: string[], matchId: string, title: string, body: string) {
  for (const id of userIds) {
    try { await admin.from('notifications').insert({ user_id: id, type: matchType(matchId), message: `${title} ${body}`.slice(0, 500) }) } catch { /* best effort */ }
    await sendPushToUser(admin, id, { title, body: body.slice(0, 160), url: `/find-a-game/match/${matchId}` }).catch(() => null)
  }
}

// A found game still waiting for this player's answer.
export async function waitingGame(admin: any, userId: string): Promise<string | null> {
  const { data: r } = await admin.from('game_requests').select('match_id').eq('user_id', userId).eq('status', 'offered').maybeSingle()
  return r?.match_id ?? null
}

// ---- A found game ---------------------------------------------------------------------------------------------

export type MatchPlayer = { id: string; name: string; level: number | null; photo: string | null; me: boolean; state: 'in' | 'waiting' | 'out' }
export type MatchView = {
  id: string; status: 'offered' | 'booked' | 'fell_through'; date: string; dayLine: string; start: string; end: string
  court: string; club: string; kind: Kind; share: string; shareCents: number; holdUntil: string; holdLabel: string
  players: MatchPlayer[]; me: MatchPlayer; bookingId: string | null; myPay: { kind: 'booking' } | { kind: 'split'; splitId: string } | null
  courtType: string | null
}

async function loadMatch(admin: any, matchId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(matchId)) return null
  const { data: m } = await admin.from('game_matches').select('*').eq('id', matchId).maybeSingle()
  if (!m) return null
  const { data: ps } = await admin.from('game_match_players').select('user_id, answer').eq('match_id', matchId)
  const { data: bk } = m.booking_id ? await admin.from('bookings').select('id, user_id, status, price_nzd, stripe_payment_id, payment_method, court_id, date, start_time, end_time, courts(name, type)').eq('id', m.booking_id).maybeSingle() : { data: null }
  const { data: splits } = m.booking_id ? await admin.from('booking_splits').select('id, user_id, status, amount_nzd').eq('booking_id', m.booking_id) : { data: [] }
  return { m, players: (ps ?? []) as any[], booking: bk as any, splits: (splits ?? []) as any[] }
}
const paidStates = (booking: any, splits: any[]) => {
  const paid = new Set<string>()
  if (booking && (booking.stripe_payment_id || booking.payment_method === 'gift' || booking.payment_method === 'credits')) paid.add(booking.user_id)
  for (const s of splits) if (s.status === 'paid' && s.user_id) paid.add(s.user_id)
  return paid
}

export async function viewMatch(admin: any, viewerId: string, matchId: string, nowMs = Date.now()): Promise<MatchView | Fail> {
  const x = await loadMatch(admin, matchId)
  if (!x || !x.players.some(p => p.user_id === viewerId)) return fail(404, 'This game can\u2019t be found.')
  const { m, booking, splits } = x
  const ids = x.players.map(p => p.user_id)
  const { data: profs } = await admin.from('profiles').select('id, full_name, nickname, skill_rating, avatar_url, deleted_at').in('id', ids)
  const pm = new Map(((profs ?? []) as any[]).map(p => [p.id, p]))
  const paid = paidStates(booking, splits)
  const players: MatchPlayer[] = x.players.map(p => {
    const pr = pm.get(p.user_id)
    return { id: p.user_id, name: p.user_id === viewerId ? 'You' : first(pr), level: pr?.skill_rating != null ? Number(pr.skill_rating) : null, photo: pr?.avatar_url ?? null, me: p.user_id === viewerId, state: (p.answer === 'out' ? 'out' : paid.has(p.user_id) ? 'in' : 'waiting') as MatchPlayer['state'] }
  }).sort((a, b) => Number(b.me) - Number(a.me))
  const me = players.find(p => p.me)!
  const tz = timezoneForVenueSlug(m.venue_slug)
  const today = venueClock(m.venue_slug, nowMs).date
  const cur = currencyForVenueSlug(m.venue_slug)
  const price = Number(booking?.price_nzd ?? 0)
  const mySplit = splits.find(s => s.user_id === viewerId)
  const shareAmount = mySplit ? Number(mySplit.amount_nzd) : toCents(price / PLAYERS)
  const myPay = m.status !== 'offered' || me.state !== 'waiting' ? null : booking?.user_id === viewerId ? { kind: 'booking' as const } : mySplit ? { kind: 'split' as const, splitId: mySplit.id } : null
  return {
    id: m.id, status: m.status, date: m.date, dayLine: `${shortDay(m.date, today)} \u00b7 ${m.kind === 'competitive' ? 'Competitive' : 'Friendly'}`,
    start: String(m.start_time).slice(0, 5), end: String(booking?.end_time ?? m.start_time).slice(0, 5),
    court: booking?.courts?.name ?? 'Court', courtType: booking?.courts?.type ?? null, club: (() => { try { return getVenue(m.venue_slug).name } catch { return m.venue_slug } })(),
    kind: m.kind, share: formatPrice(shareAmount, cur), shareCents: Math.round(shareAmount * 100), holdUntil: m.hold_until,
    holdLabel: new Date(m.hold_until).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit', timeZone: tz }).replace(' ', '\u00a0').toLowerCase(),
    players, me, bookingId: booking?.id ?? null, myPay,
  }
}

// "I can't make this one": the game is off for everyone.
export async function sayOut(admin: any, viewerId: string, matchId: string, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const x = await loadMatch(admin, matchId)
  if (!x || !x.players.some(p => p.user_id === viewerId)) return fail(404, 'This game can\u2019t be found.')
  if (x.m.status !== 'offered') return fail(400, x.m.status === 'booked' ? 'This game is already booked. Cancel it from My bookings.' : 'This game is already off.')
  await admin.from('game_match_players').update({ answer: 'out' }).eq('match_id', matchId).eq('user_id', viewerId)
  await fallThrough(admin, x, viewerId, nowMs)
  return { ok: true }
}

async function fallThrough(admin: any, x: NonNullable<Awaited<ReturnType<typeof loadMatch>>>, outId: string | null, nowMs: number) {
  const { m, booking } = x
  const { data: claimed } = await admin.from('game_matches').update({ status: 'fell_through' }).eq('id', m.id).eq('status', 'offered').select('id').maybeSingle()
  if (!claimed) return
  if (booking) {
    const { data: cancelled } = await admin.from('bookings').update({ status: 'cancelled' }).eq('id', booking.id).eq('status', 'confirmed').select('id').maybeSingle()
    if (cancelled) { try { await applyCancellationRefund(admin, booking, { byStaff: true }) } catch { /* reported inside */ } }
  }
  await admin.from('game_requests').update({ status: 'stopped', match_id: null, updated_at: new Date(nowMs).toISOString() }).eq('match_id', m.id).eq('status', 'offered')
  const today = venueClock(m.venue_slug, nowMs).date
  const when = `${shortDay(m.date, today)} ${fmtClock(String(m.start_time).slice(0, 5))}`
  let who = 'Not everyone could say they\u2019re in in time'
  if (outId) { const { data: p } = await admin.from('profiles').select('full_name, nickname').eq('id', outId).maybeSingle(); who = `${first(p)} can\u2019t make it` }
  const others = x.players.map(p => p.user_id).filter(id => id !== outId)
  await tell(admin, others, m.id, `${when} is off`, `${who}, so that game is off and any share you paid is refunded. There may be another game open on Play.`)
}

// All four paid: the game is on. Safe to call any time (a payment, a page view, the scheduled job).
export async function settleGame(admin: any, bookingId: string | null | undefined, nowMs = Date.now()): Promise<boolean> {
  if (!bookingId) return false
  const { data: m } = await admin.from('game_matches').select('id').eq('booking_id', bookingId).eq('status', 'offered').maybeSingle()
  if (!m) return false
  const x = await loadMatch(admin, m.id)
  if (!x || !x.booking || x.booking.status !== 'confirmed') return false
  const paid = paidStates(x.booking, x.splits)
  if (!x.players.every(p => paid.has(p.user_id))) return false
  const { data: claimed } = await admin.from('game_matches').update({ status: 'booked' }).eq('id', m.id).eq('status', 'offered').select('id').maybeSingle()
  if (!claimed) return false
  await admin.from('game_requests').update({ status: 'matched', updated_at: new Date(nowMs).toISOString() }).eq('match_id', m.id)
  const court = x.booking.courts?.name ?? 'the court'
  await postUpdate(admin, bookingId, `Game on! All four are in and ${court} is booked. Say hi to your group.`)
  const when = `${shortDay(x.m.date, venueClock(x.m.venue_slug, nowMs).date)} ${fmtClock(String(x.m.start_time).slice(0, 5))}`
  await tell(admin, x.players.map(p => p.user_id), m.id, 'Game on!', `All four are in for ${when}. ${court} is booked. Say hi to your group in the chat.`)
  return true
}

// The scheduled job (every 15 minutes): settle any game whose payments all landed and let go of holds that ran out.
// Anyone still down as looking from before is stopped.
export async function findGameJobs(admin: any, nowMs = Date.now()): Promise<{ settled: number; released: number }> {
  await admin.from('game_requests').update({ status: 'stopped', updated_at: new Date(nowMs).toISOString() }).eq('status', 'looking')
  const { data: open } = await admin.from('game_matches').select('id, booking_id, hold_until').eq('status', 'offered').limit(500)
  let settled = 0, released = 0
  for (const m of (open ?? []) as any[]) {
    if (await settleGame(admin, m.booking_id, nowMs)) { settled++; continue }
    if (Date.parse(m.hold_until) <= nowMs) { const x = await loadMatch(admin, m.id); if (x) { await fallThrough(admin, x, null, nowMs); released++ } }
  }
  return { settled, released }
}
