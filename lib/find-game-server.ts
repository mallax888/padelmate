// Find me a game, on the server: save a request, find four, hold a court as a normal split booking (the earliest
// requester books it, the other three get a share each), and turn it into "Game on" once all four have paid. A game
// nobody can complete (someone can't make it, or the hold runs out) is cancelled the normal way, which refunds any
// share already paid, and everyone else goes back to looking.
import { getVenue, VENUES } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { fmtClock } from '@/lib/clock'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'
import { computeCourtPrice, toCents } from '@/lib/pricing'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { DAY_KEYS } from '@/lib/venue-hours'
import { sendPushToUser } from '@/lib/push'
import { postUpdate } from '@/lib/chat-server'
import { applyCancellationRefund } from '@/lib/cancellation'
import { isDeleted } from '@/lib/deleted'
import {
  cleanSlots, findGroups, groupKey, firstFreeStart, alsoLooking, holdUntil, slotLabel, slotKey,
  GAME_MINUTES, MIN_LEAD_MINUTES, DEFAULT_LEVEL, PLAYERS, type Group, type Kind, type Part, type Req, type Slot,
} from '@/lib/find-game'

type Fail = { error: string; status: number }
const fail = (status: number, error: string): Fail => ({ error, status })
const HOME_TZ_VENUE = VENUES[0]?.slug ?? ''
const todayFor = (venue: string, nowMs: number) => venueClock(venue || HOME_TZ_VENUE, nowMs).date
const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dayKeyOf = (date: string) => DAY_KEYS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7]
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

// Live requests (looking), with each person's level and only the times still to come.
async function liveRequests(admin: any, nowMs: number): Promise<Req[]> {
  const { data } = await admin.from('game_requests').select('id, user_id, venues, slots, kind, level, created_at').eq('status', 'looking').limit(2000)
  const rows = (data ?? []) as any[]
  return rows.map(r => ({
    id: r.id, userId: r.user_id, kind: r.kind as Kind, venues: (r.venues ?? []) as string[], createdAt: r.created_at,
    level: Number(r.level ?? DEFAULT_LEVEL), slots: cleanSlots(r.slots, todayFor(r.venues?.[0], nowMs)),
  })).filter(r => r.slots.length && r.venues.length)
}

// ---- Asking ---------------------------------------------------------------------------------------------------

export async function saveRequest(admin: any, userId: string, body: any, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const venues = Array.from(new Set((Array.isArray(body?.venues) ? body.venues : []).filter((v: any) => typeof v === 'string' && VENUES.some(x => x.slug === v)))) as string[]
  if (!venues.length) return fail(400, 'Pick at least one club.')
  const kind: Kind = body?.kind === 'competitive' ? 'competitive' : 'friendly'
  const slots = cleanSlots(body?.slots, todayFor(venues[0], nowMs))
  if (!slots.length) return fail(400, 'Tap at least one time you can play.')
  const { data: me } = await admin.from('profiles').select('skill_rating, deleted_at').eq('id', userId).maybeSingle()
  if (!me || isDeleted(me)) return fail(403, 'Sign in to find a game.')
  const { data: live } = await admin.from('game_requests').select('id, status').eq('user_id', userId).in('status', ['looking', 'offered']).maybeSingle()
  if (live?.status === 'offered') return fail(400, 'You already have a game waiting for you. Say if you\u2019re in first.')
  const row = { venues, slots, kind, level: me.skill_rating ?? DEFAULT_LEVEL, updated_at: new Date(nowMs).toISOString() }
  const { error } = live
    ? await admin.from('game_requests').update(row).eq('id', live.id)
    : await admin.from('game_requests').insert({ ...row, user_id: userId, status: 'looking' })
  if (error) return fail(500, 'Could not save that. Please try again.')
  await runMatcher(admin, nowMs).catch(() => null)
  return { ok: true }
}

export async function stopLooking(admin: any, userId: string): Promise<{ ok: true }> {
  await admin.from('game_requests').update({ status: 'stopped', updated_at: new Date().toISOString() }).eq('user_id', userId).eq('status', 'looking')
  return { ok: true }
}

export type MineView =
  | { state: 'none' }
  | { state: 'looking'; slots: Slot[]; labels: string[]; venues: string[]; kind: Kind; level: number; others: number }
  | { state: 'offered'; matchId: string }

export async function viewMine(admin: any, userId: string, nowMs = Date.now()): Promise<MineView> {
  const { data: r } = await admin.from('game_requests').select('id, user_id, venues, slots, kind, level, status, match_id, created_at').eq('user_id', userId).in('status', ['looking', 'offered']).maybeSingle()
  if (!r) return { state: 'none' }
  if (r.status === 'offered' && r.match_id) return { state: 'offered', matchId: r.match_id }
  const today = todayFor(r.venues?.[0], nowMs)
  const me: Req = { id: r.id, userId, kind: r.kind, venues: r.venues ?? [], slots: cleanSlots(r.slots, today), level: Number(r.level ?? DEFAULT_LEVEL), createdAt: r.created_at }
  const others = alsoLooking(me, await liveRequests(admin, nowMs))
  return { state: 'looking', slots: me.slots, labels: me.slots.map(s => slotLabel(s, today, addDays(today, 1))), venues: me.venues, kind: me.kind, level: me.level, others }
}

// ---- Matching ---------------------------------------------------------------------------------------------------

// Make as many games as the requests allow. A time with no free court is skipped and the next best tried.
export async function runMatcher(admin: any, nowMs = Date.now()): Promise<number> {
  let reqs = await liveRequests(admin, nowMs)
  if (reqs.length < PLAYERS) return 0
  const settings = await loadVenueSettings(admin).catch(() => ({}))
  const skip = new Set<string>()
  let made = 0
  for (let guard = 0; guard < 25; guard++) {
    const g = findGroups(reqs, skip)[0]
    if (!g) break
    const ok = await offer(admin, g, settings, nowMs)
    if (!ok) { skip.add(groupKey(g)); continue }
    made++
    const used = new Set(g.players.map(p => p.userId))
    reqs = reqs.filter(r => !used.has(r.userId))
  }
  return made
}

async function offer(admin: any, g: Group, settings: any, nowMs: number): Promise<boolean> {
  const { data: courts } = await admin.from('courts').select('id, name, type, price_per_hour, price_per_hour_peak').eq('venue_slug', g.venue).eq('is_active', true).order('name')
  const list = ((courts ?? []) as any[]).filter(c => !String(c.type ?? '').startsWith('Lesson'))
  if (!list.length) return false
  const { data: taken } = await admin.from('bookings').select('court_id, start_time, end_time').eq('date', g.date).in('court_id', list.map(c => c.id)).in('status', ['confirmed', 'pending', 'blocked'])
  const busy = (court: string, start: string, end: string) => ((taken ?? []) as any[]).some(t => t.court_id === court && String(t.start_time).slice(0, 5) < end && String(t.end_time ?? t.start_time).slice(0, 5) > start)
  const hours = weekFor(settings, g.venue)[dayKeyOf(g.date)]
  const clock = venueClock(g.venue, nowMs)
  const earliest = g.date === clock.date ? clock.minutes + MIN_LEAD_MINUTES : g.date < clock.date ? 24 * 60 : 0
  const spot = firstFreeStart({ part: g.part, courts: list.map(c => c.id), busy, open: hours?.open ?? null, close: hours?.close ?? null, earliest })
  if (!spot) return false
  const court = list.find(c => c.id === spot.court)
  const price = computeCourtPrice(court, g.date, spot.start, GAME_MINUTES / 60, 0)
  const share = toCents(price / PLAYERS)
  const tz = timezoneForVenueSlug(g.venue)
  const startMs = venueInstant(g.date, `${spot.start}:00`, tz).getTime()
  const holdMs = holdUntil(nowMs, startMs)
  if (holdMs <= nowMs + 10 * 60_000) return false
  const players = [...g.players].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const host = players[0]
  // The court is held as a normal split booking: the earliest requester books it, the other three owe a share.
  const { data: bk, error } = await admin.from('bookings').insert({
    user_id: host.userId, court_id: spot.court, date: g.date, start_time: `${spot.start}:00`, end_time: `${spot.end}:00`, duration_minutes: GAME_MINUTES,
    status: 'confirmed', price_nzd: price, payment_method: 'card', notes: 'Find me a game', share_deadline_exempt: true, pay_by: new Date(holdMs).toISOString(),
  }).select('id').single()
  if (error || !bk) return false
  const { error: sErr } = await admin.from('booking_splits').insert(players.slice(1).map(p => ({ booking_id: bk.id, invited_by: host.userId, user_id: p.userId, amount_nzd: share, status: 'pending' })))
  const { data: m, error: mErr } = sErr ? { data: null, error: sErr } : await admin.from('game_matches').insert({
    booking_id: bk.id, venue_slug: g.venue, court_id: spot.court, date: g.date, start_time: `${spot.start}:00`, part: g.part, kind: g.kind, hold_until: new Date(holdMs).toISOString(),
  }).select('id').single()
  if (mErr || !m) {
    await admin.from('booking_splits').delete().eq('booking_id', bk.id)
    await admin.from('bookings').delete().eq('id', bk.id)
    return false
  }
  await admin.from('game_match_players').insert(players.map(p => ({ match_id: m.id, user_id: p.userId, request_id: p.id })))
  await admin.from('game_requests').update({ status: 'offered', match_id: m.id, updated_at: new Date(nowMs).toISOString() }).in('id', players.map(p => p.id))
  const when = `${shortDay(g.date, venueClock(g.venue, nowMs).date)}, ${fmtClock(spot.start)} at ${clubShort(g.venue)}`
  const until = new Date(holdMs).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit', timeZone: tz }).toLowerCase()
  await tell(admin, players.map(p => p.userId), m.id, 'Game found!', `${when}. Four players at your level. Say you\u2019re in by ${until} to lock it in.`)
  return true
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

// "I can't make this one": the game is off for everyone; the others go straight back to looking.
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
  const { data: reqs } = await admin.from('game_requests').select('id, user_id, slots').eq('match_id', m.id).eq('status', 'offered')
  for (const r of (reqs ?? []) as any[]) {
    // The person who can't make it keeps looking at their other times; everyone else keeps all of theirs.
    const slots = r.user_id === outId ? ((r.slots ?? []) as Slot[]).filter(s => slotKey(s) !== `${m.date}|${m.part}`) : r.slots
    await admin.from('game_requests').update({ status: (slots ?? []).length ? 'looking' : 'stopped', match_id: null, slots, updated_at: new Date(nowMs).toISOString() }).eq('id', r.id)
  }
  const today = venueClock(m.venue_slug, nowMs).date
  const when = `${shortDay(m.date, today)} ${fmtClock(String(m.start_time).slice(0, 5))}`
  let who = 'Not everyone could say they\u2019re in in time'
  if (outId) { const { data: p } = await admin.from('profiles').select('full_name, nickname').eq('id', outId).maybeSingle(); who = `${first(p)} can\u2019t make it` }
  const others = x.players.map(p => p.user_id).filter(id => id !== outId)
  await tell(admin, others, m.id, `${when} is off`, `${who}, so that game is off and any share you paid is refunded. Don\u2019t worry, we\u2019re still looking for you.`)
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

// The scheduled job (every 15 minutes): settle any game whose payments all landed, let go of holds that ran out,
// then look for new games.
export async function findGameJobs(admin: any, nowMs = Date.now()): Promise<{ settled: number; released: number; made: number }> {
  const { data: open } = await admin.from('game_matches').select('id, booking_id, hold_until').eq('status', 'offered').limit(500)
  let settled = 0, released = 0
  for (const m of (open ?? []) as any[]) {
    if (await settleGame(admin, m.booking_id, nowMs)) { settled++; continue }
    if (Date.parse(m.hold_until) <= nowMs) { const x = await loadMatch(admin, m.id); if (x) { await fallThrough(admin, x, null, nowMs); released++ } }
  }
  const made = await runMatcher(admin, nowMs)
  return { settled, released, made }
}

export type { Part }
