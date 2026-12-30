// Server-only: leagues that run themselves (069_leagues.sql). The club sets one up once; pairs enter (and pay the
// entry fee); at the start the pairs are put in divisions by level, every match is fixed, and a court is booked for
// it. Each match booking has the four players on it, so it shows in My bookings, has a game chat, and "Who won?"
// asks for the result, which updates the table. Unplayed matches become draws the Monday after. Rules that need no
// database are in lib/leagues.ts.
import { getVenue } from '@/lib/venues'
import { fmtClock } from '@/lib/clock'
import { venueClock } from '@/lib/today'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { sendPushToUser } from '@/lib/push'
import { noteOwners } from '@/lib/owner-notes-server'
import { postUpdate } from '@/lib/chat-server'
import { createCheckout, paymentTarget } from '@/lib/club-payments'
import { refundIntent } from '@/lib/cancellation'
import { isDeleted } from '@/lib/deleted'
import { covers } from '@/lib/team'
import { isManagerRole } from '@/lib/view-mode'
import type { TeamCaller } from '@/lib/team-server'
import { roundRobin, divisionsByLevel, nights, slotsOf, endOf, place, standings, drawAfter, DAYS, type Row } from '@/lib/leagues'

type Fail = { ok: false; status: number; error: string }
const fail = (status: number, error: string): Fail => ({ ok: false, status, error })
const NOT_ON = fail(503, "Leagues aren't switched on yet. Run the 069 database change first.")
const missingTable = (e: any) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? ''))
const isId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)
const first = (p: any) => (isDeleted(p) ? 'Deleted player' : (p?.nickname || p?.full_name?.split(' ')[0] || 'Player')) as string
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (date: string) => { const [y, m, d] = date.split('-').map(Number); return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()].slice(0, 3)} ${d} ${MONTHS[m - 1]}` }

export const canRun = (caller: TeamCaller | null, venueSlug: string) => !!caller && isManagerRole(caller.role) && covers(caller.reach, { kind: 'club', venueSlug })

async function profilesOf(admin: any, ids: string[]) {
  const { data } = ids.length ? await admin.from('profiles').select('id, full_name, nickname, avatar_url, skill_rating, deleted_at').in('id', Array.from(new Set(ids))) : { data: [] }
  return new Map(((data ?? []) as any[]).map(p => [p.id as string, p]))
}
async function tell(admin: any, ids: string[], type: string, title: string, message: string, url: string) {
  for (const id of Array.from(new Set(ids))) {
    try { await admin.from('notifications').insert({ user_id: id, type, message: message.slice(0, 500) }) } catch { /* best effort */ }
    await sendPushToUser(admin, id, { title, body: message.slice(0, 140), url }).catch(() => null)
  }
}

// ---- Setting one up -------------------------------------------------------------------------------------------

export type NewLeague = { venueSlug: string; name: string; night: number; startTime: string; endTime: string; startsOn: string; divisionSize: number; entry: number; courtIds: string[]; matchMinutes?: number }

export async function createLeague(admin: any, caller: TeamCaller, b: any, nowMs = Date.now()): Promise<{ ok: true; id: string } | Fail> {
  if (typeof b?.venueSlug !== 'string' || !canRun(caller, b.venueSlug)) return fail(403, 'Only the club team can set up a league.')
  const name = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : ''
  if (name.length < 2 || name.length > 60) return fail(400, 'Give the league a name (up to 60 letters).')
  const night = Number(b.night)
  if (!Number.isInteger(night) || night < 0 || night > 6) return fail(400, 'Pick the night it is played.')
  const hhmm = /^\d{2}:\d{2}$/
  if (!hhmm.test(b.startTime) || !hhmm.test(b.endTime) || b.endTime <= b.startTime) return fail(400, 'Pick a start and finish time.')
  const matchMinutes = Number(b.matchMinutes ?? 90)
  if (![60, 90, 120].includes(matchMinutes)) return fail(400, 'Matches are 60, 90 or 120 minutes.')
  if (!slotsOf(b.startTime, b.endTime, matchMinutes).length) return fail(400, `There isn't room for a ${matchMinutes}-minute match between those times.`)
  const today = venueClock(b.venueSlug, nowMs).date
  if (typeof b.startsOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.startsOn) || b.startsOn < today) return fail(400, 'Pick a start date from today on.')
  const size = Number(b.divisionSize)
  if (!Number.isInteger(size) || size < 3 || size > 12) return fail(400, 'Divisions are 3 to 12 pairs.')
  const entry = Number(b.entry)
  if (!Number.isFinite(entry) || entry < 0 || entry > 1000) return fail(400, 'The entry fee is $0 to $1,000 a pair.')
  const courtIds = Array.isArray(b.courtIds) ? b.courtIds.filter(isId) : []
  const { data: courts } = courtIds.length ? await admin.from('courts').select('id').eq('venue_slug', b.venueSlug).in('id', courtIds) : { data: [] }
  if (!(courts ?? []).length || (courts ?? []).length !== courtIds.length) return fail(400, 'Pick at least one of your courts.')
  const { data, error } = await admin.from('leagues').insert({
    venue_slug: b.venueSlug, name, night, start_time: b.startTime, end_time: b.endTime, match_minutes: matchMinutes, starts_on: b.startsOn,
    division_size: size, entry_cents: Math.round(entry * 100), court_ids: courtIds, created_by: caller.id,
  }).select('id').single()
  if (error || !data) return missingTable(error) ? NOT_ON : fail(500, 'Could not save the league. Try again.')
  return { ok: true, id: data.id }
}

// A pair that started to pay and never did stops counting after this long (Stripe's page closes after 32 minutes).
const UNPAID_MINUTES = 40
const stale = (t: any, nowMs: number) => t.status === 'unpaid' && nowMs - Date.parse(t.created_at) > UNPAID_MINUTES * 60000

// ---- Entering -------------------------------------------------------------------------------------------------

export async function enterLeague(admin: any, viewerId: string, leagueId: string, partnerId: unknown, appUrl: string, nowMs = Date.now()): Promise<{ ok: true; url?: string } | Fail> {
  if (!isId(leagueId)) return fail(404, "That league can't be found.")
  const { data: lg, error } = await admin.from('leagues').select('*').eq('id', leagueId).maybeSingle()
  if (missingTable(error)) return NOT_ON
  if (!lg) return fail(404, "That league can't be found.")
  if (lg.status !== 'signup') return fail(400, 'Sign-ups for this league have closed.')
  const { data: rows } = await admin.from('league_teams').select('id, player1, player2, status, created_at').eq('league_id', leagueId).neq('status', 'withdrawn')
  const all = (rows ?? []) as any[]
  // Entered but not paid yet: open the payment again.
  const unpaid = all.find(t => t.status === 'unpaid' && t.player1 === viewerId)
  if (unpaid && (partnerId === undefined || partnerId === unpaid.player2)) {
    try { return { ok: true, url: await payEntry(admin, lg, unpaid.id, await profilesOf(admin, [viewerId, unpaid.player2]), viewerId, unpaid.player2, appUrl) } } catch (err: any) { return fail(500, err?.message ?? 'Could not open the payment. Try again.') }
  }
  if (!isId(partnerId) || partnerId === viewerId) return fail(400, 'Pick your partner.')
  const ps = await profilesOf(admin, [viewerId, partnerId])
  if (!ps.get(partnerId) || isDeleted(ps.get(partnerId))) return fail(400, "That partner can't be found.")
  const has = (t: any) => [t.player1, t.player2].some(p => p === viewerId || p === partnerId)
  const old = all.filter(t => has(t) && stale(t, nowMs))
  if (old.length) await admin.from('league_teams').update({ status: 'withdrawn' }).in('id', old.map(t => t.id)).eq('status', 'unpaid')
  const taken = all.filter(t => !old.includes(t)).flatMap(t => [t.player1, t.player2])
  if (taken.includes(viewerId)) return fail(400, "You're already in this league.")
  if (taken.includes(partnerId)) return fail(400, `${first(ps.get(partnerId))} is already in this league with someone else.`)
  const free = lg.entry_cents === 0
  const { data: team, error: insErr } = await admin.from('league_teams').insert({ league_id: leagueId, player1: viewerId, player2: partnerId, status: free ? 'paid' : 'unpaid' }).select('id').single()
  if (insErr || !team) return fail(500, 'Could not enter you. Try again.')
  // Both partners entering at the same moment: the first one stands.
  const { data: now } = await admin.from('league_teams').select('id, player1, player2, created_at').eq('league_id', leagueId).neq('status', 'withdrawn')
  const firstIn = ((now ?? []) as any[]).filter(has).sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1))[0]
  if (firstIn && firstIn.id !== team.id) { await admin.from('league_teams').delete().eq('id', team.id); return fail(400, "You're already in this league.") }
  const venue = getVenue(lg.venue_slug)
  if (free) {
    await tell(admin, [partnerId], 'league_entered', `You're in ${lg.name}`, `${first(ps.get(viewerId))} entered you both in ${lg.name} at ${venue.name}.`, `/leagues/${leagueId}`)
    return { ok: true }
  }
  try {
    return { ok: true, url: await payEntry(admin, lg, team.id, ps, viewerId, partnerId, appUrl) }
  } catch (err: any) {
    await admin.from('league_teams').delete().eq('id', team.id)
    return fail(500, err?.message ?? 'Could not open the payment. Try again.')
  }
}

async function payEntry(admin: any, lg: any, teamId: string, ps: Map<string, any>, viewerId: string, partnerId: string, appUrl: string): Promise<string | undefined> {
  const checkout = await createCheckout({
    payment_method_types: ['card'],
    line_items: [{ price_data: { currency: currencyForVenueSlug(lg.venue_slug), product_data: { name: `${lg.name} entry`, description: `${first(ps.get(viewerId))} & ${first(ps.get(partnerId))} · ${getVenue(lg.venue_slug).name}` }, unit_amount: lg.entry_cents }, quantity: 1 }],
    mode: 'payment',
    success_url: `${appUrl}/leagues/${lg.id}?entered=1`,
    cancel_url: `${appUrl}/leagues/${lg.id}`,
    metadata: { type: 'league_entry', leagueTeamId: teamId, userId: viewerId },
  }, await paymentTarget(admin, lg.venue_slug, lg.entry_cents))
  await admin.from('league_teams').update({ stripe_session_id: checkout.id }).eq('id', teamId)
  return checkout.url ?? undefined
}

// The entry fee was paid (Stripe webhook). Only the first delivery flips it, so a retry tells nobody twice.
export async function markEntryPaid(admin: any, teamId: string, paymentId: string | null): Promise<void> {
  const { data: row } = await admin.from('league_teams').select('status, stripe_payment_id, player1, league_id, leagues(name, status)').eq('id', teamId).maybeSingle()
  const { data: t } = row?.status === 'unpaid' && row.leagues?.status === 'signup'
    ? await admin.from('league_teams').update({ status: 'paid', stripe_payment_id: paymentId }).eq('id', teamId).eq('status', 'unpaid').select('player1, player2, league_id').maybeSingle()
    : { data: null }
  if (!t) {
    // Not taken. A repeat about the payment already on the entry is fine; any other money goes back: the entry was already
    // paid, the pair had left, or the league had started without them.
    const { data: now } = await admin.from('league_teams').select('status, stripe_payment_id').eq('id', teamId).maybeSingle()
    if (!paymentId || now?.stripe_payment_id === paymentId) return
    const back = await refundIntent(paymentId, `league-${teamId}-${paymentId}`)
    if (now?.status === 'unpaid') await admin.from('league_teams').update({ status: 'withdrawn' }).eq('id', teamId).eq('status', 'unpaid')
    const name = row?.leagues?.name ?? 'the league', started = !!row && !['signup', 'cancelled'].includes(row.leagues?.status)
    const why = now?.status === 'paid' ? `Your entry for ${name} was already paid for` : started ? `${name} had already started when your payment went through` : `Your pair had already left ${name} when the payment went through`
    if (row?.player1) await tell(admin, [row.player1], 'league_withdrawn', back ? 'Entry refunded' : 'About your payment', back ? `${why}, so it's being refunded to your card.` : `${why}. We're refunding it and will be in touch.`, `/leagues/${row.league_id}`)
    return
  }
  const { data: lg } = await admin.from('leagues').select('name, venue_slug').eq('id', t.league_id).maybeSingle()
  const ps = await profilesOf(admin, [t.player1, t.player2])
  await tell(admin, [t.player2], 'league_entered', `You're in ${lg?.name ?? 'the league'}`, `${first(ps.get(t.player1))} entered you both in ${lg?.name ?? 'a league'}. The entry is paid.`, `/leagues/${t.league_id}`)
}

// Leaving before the league starts: no courts are booked yet, so a paid entry goes back in full to the card it came from.
export async function withdraw(admin: any, viewerId: string, leagueId: string): Promise<{ ok: true; refunded: boolean } | Fail> {
  if (!isId(leagueId)) return fail(404, "That league can't be found.")
  const { data: lg } = await admin.from('leagues').select('name, venue_slug, status, entry_cents').eq('id', leagueId).maybeSingle()
  if (!lg) return fail(404, "That league can't be found.")
  if (lg.status !== 'signup') return fail(400, 'The league has started. Ask the club if you need to drop out.')
  const { data: teams } = await admin.from('league_teams').select('id, player1, player2, status, stripe_payment_id').eq('league_id', leagueId).neq('status', 'withdrawn')
  const mine = ((teams ?? []) as any[]).find(t => t.player1 === viewerId || t.player2 === viewerId)
  if (!mine) return fail(404, "You're not in this league.")
  const { data: out } = await admin.from('league_teams').update({ status: 'withdrawn' }).eq('id', mine.id).eq('status', mine.status).select('id').maybeSingle()
  if (!out) return fail(409, 'Your entry has just changed. Refresh and try again.')
  // The club pressed Start at the same moment: the matches may have them in, so they stay.
  const { data: now } = await admin.from('leagues').select('status').eq('id', leagueId).maybeSingle()
  if (now?.status !== 'signup') {
    await admin.from('league_teams').update({ status: mine.status }).eq('id', mine.id)
    return fail(400, 'The league has just started. Ask the club if you need to drop out.')
  }
  const paid = mine.status === 'paid' && lg.entry_cents > 0 && !!mine.stripe_payment_id
  const refunded = paid ? await refundIntent(mine.stripe_payment_id, `league-${mine.id}`) : false
  const money = formatPrice(lg.entry_cents / 100, currencyForVenueSlug(lg.venue_slug))
  const ps = await profilesOf(admin, [mine.player1, mine.player2])
  const pair = `${first(ps.get(mine.player1))} & ${first(ps.get(mine.player2))}`
  const other = mine.player1 === viewerId ? mine.player2 : mine.player1
  // A partner only hears they're in once the entry is paid, so until then there is nothing to undo.
  if (mine.status === 'paid') await tell(admin, [other], 'league_withdrawn', `Out of ${lg.name}`, `${first(ps.get(viewerId))} took your pair out of ${lg.name}.${refunded ? ` The ${money} entry is being refunded to ${other === mine.player1 ? 'your' : `${first(ps.get(mine.player1))}'s`} card.` : ''}`, `/leagues/${leagueId}`)
  if (paid) await noteOwners(admin, lg.venue_slug, `${pair} left ${lg.name} before it started. ${refunded ? `Their ${money} entry has been refunded.` : `Their ${money} entry could not be refunded automatically: please refund it in your Stripe account.`}`, { type: 'league_withdrawn' })
  return { ok: true, refunded }
}

// ---- Starting: divisions, fixtures and courts ----------------------------------------------------------------

export async function startLeague(admin: any, caller: TeamCaller, leagueId: string, nowMs = Date.now()): Promise<{ ok: true; matches: number; divisions: number } | Fail> {
  if (!isId(leagueId)) return fail(404, "That league can't be found.")
  const { data: lg } = await admin.from('leagues').select('*').eq('id', leagueId).maybeSingle()
  if (!lg) return fail(404, "That league can't be found.")
  if (!canRun(caller, lg.venue_slug)) return fail(403, 'Only the club team can start the league.')
  if (lg.status !== 'signup') return fail(400, 'This league has already started.')
  // Taken by this press only, before anything is booked, so pressing twice can't make two sets of matches. From here on
  // a payment that lands is refunded (markEntryPaid).
  const { data: mine } = await admin.from('leagues').update({ status: 'running' }).eq('id', leagueId).eq('status', 'signup').select('id').maybeSingle()
  if (!mine) return fail(400, 'This league has already started.')
  const reopen = () => admin.from('leagues').update({ status: 'signup' }).eq('id', leagueId).eq('status', 'running')
  try {
    const r = await buildLeague(admin, lg, nowMs)
    if (!r.ok) await reopen()
    return r
  } catch (err) { await reopen(); throw err }
}

async function buildLeague(admin: any, lg: any, nowMs: number): Promise<{ ok: true; matches: number; divisions: number } | Fail> {
  const leagueId = lg.id as string
  const { data: teamRows } = await admin.from('league_teams').select('id, player1, player2').eq('league_id', leagueId).eq('status', 'paid')
  const teams = (teamRows ?? []) as any[]
  if (teams.length < 3) return fail(400, `A league needs at least 3 pairs with their entry paid. It has ${teams.length}.`)
  const ps = await profilesOf(admin, teams.flatMap(t => [t.player1, t.player2]))
  const lvl = (id: string) => Number(ps.get(id)?.skill_rating ?? 3)
  const divisions = divisionsByLevel(teams.map(t => ({ ...t, level: (lvl(t.player1) + lvl(t.player2)) / 2 })), lg.division_size)
  const fixtures = divisions.map((d, di) => roundRobin(d.map(t => t.id as string)).map(r => r.map(([a, b]) => ({ division: di + 1, team1: a, team2: b }))))
  const roundsCount = Math.max(...fixtures.map(f => f.length))
  const byRound = Array.from({ length: roundsCount }, (_, r) => fixtures.flatMap(f => (f[r] ?? []).map(m => ({ ...m, round: r + 1 }))))
  const today = venueClock(lg.venue_slug, nowMs).date
  const dates = nights(lg.starts_on > today ? lg.starts_on : today, lg.night, roundsCount)
  const slots = slotsOf(String(lg.start_time), String(lg.end_time), lg.match_minutes)
  const { data: taken } = await admin.from('bookings').select('court_id, date, start_time, end_time').in('court_id', lg.court_ids).in('date', dates).in('status', ['confirmed', 'pending', 'blocked'])
  const busy = (date: string, court: string, start: string) => {
    const end = endOf(start, lg.match_minutes)
    return ((taken ?? []) as any[]).some(t => t.date === date && t.court_id === court && t.start_time < end && (t.end_time ?? t.start_time) > start)
  }
  const placed = place(byRound, dates, slots, lg.court_ids, busy)
  if ('need' in placed) return fail(400, `There isn't room on ${dayLabel(placed.date)}: ${placed.need} matches but only ${placed.room} free court times. Add a court, finish later, or make divisions smaller.`)

  const teamOf = new Map(teams.map(t => [t.id as string, t]))
  const made: string[] = []
  const undo = async () => { if (made.length) { await admin.from('league_matches').delete().eq('league_id', leagueId); await admin.from('booking_splits').delete().in('booking_id', made); await admin.from('bookings').delete().in('id', made) } }
  for (const m of placed.placed) {
    const t1 = teamOf.get(m.team1), t2 = teamOf.get(m.team2)
    const { data: bk, error } = await admin.from('bookings').insert({
      user_id: t1.player1, court_id: m.court, date: m.date, start_time: m.start, end_time: endOf(m.start, lg.match_minutes), duration_minutes: lg.match_minutes,
      status: 'confirmed', price_nzd: 0, payment_method: 'counter', notes: `League: ${lg.name} · Round ${m.round}`, share_deadline_exempt: true,
    }).select('id').single()
    if (error || !bk) { await undo(); return fail(409, `A court was booked by someone else while setting up (${dayLabel(m.date)}). Try again.`) }
    made.push(bk.id)
    await admin.from('booking_splits').insert([t1.player2, t2.player1, t2.player2].map(u => ({ booking_id: bk.id, invited_by: t1.player1, user_id: u, amount_nzd: 0, status: 'paid' })))
    const { error: mErr } = await admin.from('league_matches').insert({ league_id: leagueId, division: m.division, round: m.round, team1: m.team1, team2: m.team2, date: m.date, start_time: m.start, court_id: m.court, booking_id: bk.id })
    if (mErr) { await undo(); return fail(500, 'Could not save the fixtures. Try again.') }
  }
  for (let di = 0; di < divisions.length; di++) for (const t of divisions[di]) await admin.from('league_teams').update({ division: di + 1 }).eq('id', t.id)

  // Tell every player their first match, and mark each match's chat.
  const { data: courtNames } = await admin.from('courts').select('id, name').in('id', lg.court_ids)
  const cn = new Map(((courtNames ?? []) as any[]).map(c => [c.id, c.name]))
  const pairName = (t: any) => `${first(ps.get(t.player1))} & ${first(ps.get(t.player2))}`
  for (const m of placed.placed) {
    const bkId = made[placed.placed.indexOf(m)]
    await postUpdate(admin, bkId, `League match · ${lg.name} · Round ${m.round}`)
    if (m.round !== 1) continue
    const t1 = teamOf.get(m.team1), t2 = teamOf.get(m.team2)
    const line = `${lg.name} starts ${dayLabel(m.date)}. ${pairName(t1)} vs ${pairName(t2)}, ${fmtClock(m.start)} on ${cn.get(m.court) ?? 'court'}. It's booked.`
    await tell(admin, [t1.player1, t1.player2, t2.player1, t2.player2], 'league_started', `${lg.name} is on`, line, `/leagues/${leagueId}`)
  }
  const sitOut = divisions.flatMap(d => d).filter(t => !placed.placed.some(m => m.round === 1 && (m.team1 === t.id || m.team2 === t.id)))
  for (const t of sitOut) await tell(admin, [t.player1, t.player2], 'league_started', `${lg.name} is on`, `${lg.name} has started. You sit out round 1; your fixtures are on the league page.`, `/leagues/${leagueId}`)
  return { ok: true, matches: placed.placed.length, divisions: divisions.length }
}

// ---- Results, subs and the weekly tidy-up --------------------------------------------------------------------

// "Who won?" was confirmed for a league match booking: record which pair won. Sides are matched to pairs by who
// played (subs count for the pair they stood in for).
export async function recordFromClaim(admin: any, bookingId: string | null, side1: string[], side2: string[], winnerSide: 1 | 2): Promise<void> {
  if (!bookingId) return
  try {
    const { data: m } = await admin.from('league_matches').select('id, team1, team2, subs, winner, league_id').eq('booking_id', bookingId).maybeSingle()
    if (!m || m.winner) return
    const { data: ts } = await admin.from('league_teams').select('id, player1, player2').in('id', [m.team1, m.team2])
    const subs = (m.subs ?? {}) as Record<string, string>
    const playersOf = (id: string) => { const t = ((ts ?? []) as any[]).find(x => x.id === id); return t ? [t.player1, t.player2].map((p: string) => subs[p] ?? p) : [] }
    const p1 = playersOf(m.team1)
    const side1IsTeam1 = side1.some(p => p1.includes(p)) && !side2.some(p => p1.includes(p))
    const side1IsTeam2 = side2.some(p => p1.includes(p)) && !side1.some(p => p1.includes(p))
    if (!side1IsTeam1 && !side1IsTeam2) return
    const winner = (winnerSide === 1) === side1IsTeam1 ? '1' : '2'
    await admin.from('league_matches').update({ winner, decided_at: new Date().toISOString() }).eq('id', m.id).is('winner', null)
    await finishIfDone(admin, m.league_id)
  } catch (err) { console.error('Could not record the league result', bookingId, err) }
}

// The club team sets a result themselves (or a draw).
export async function setResult(admin: any, caller: TeamCaller, matchId: string, winner: unknown): Promise<{ ok: true } | Fail> {
  if (!isId(matchId) || !['1', '2', 'draw'].includes(String(winner))) return fail(400, 'Invalid request.')
  const { data: m } = await admin.from('league_matches').select('id, league_id, leagues(venue_slug)').eq('id', matchId).maybeSingle()
  if (!m) return fail(404, "That match can't be found.")
  if (!canRun(caller, (m.leagues as any)?.venue_slug)) return fail(403, 'Only the club team can set a result.')
  await admin.from('league_matches').update({ winner: String(winner), decided_at: new Date().toISOString() }).eq('id', matchId)
  await finishIfDone(admin, m.league_id)
  return { ok: true }
}

async function finishIfDone(admin: any, leagueId: string) {
  const { data: open } = await admin.from('league_matches').select('id').eq('league_id', leagueId).is('winner', null).limit(1)
  if (!(open ?? []).length) await admin.from('leagues').update({ status: 'finished' }).eq('id', leagueId).eq('status', 'running')
}

// "Can't make it?": a player sends a sub for one match. The sub takes their place on the booking (and in its chat);
// the result still counts for the pair.
export async function sendSub(admin: any, viewerId: string, matchId: string, subId: unknown, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  if (!isId(matchId) || !isId(subId) || subId === viewerId) return fail(400, 'Pick who is standing in for you.')
  const { data: m } = await admin.from('league_matches').select('*, leagues(name, venue_slug)').eq('id', matchId).maybeSingle()
  if (!m || !m.booking_id) return fail(404, "That match can't be found.")
  if (m.winner) return fail(400, 'This match has already been decided.')
  if (m.date < venueClock((m.leagues as any)?.venue_slug ?? '', nowMs).date) return fail(400, 'This match has already been played.')
  const { data: ts } = await admin.from('league_teams').select('player1, player2').in('id', [m.team1, m.team2])
  const subs = (m.subs ?? {}) as Record<string, string>
  const regulars = ((ts ?? []) as any[]).flatMap(t => [t.player1, t.player2])
  const playing = regulars.map(p => subs[p] ?? p)
  if (!playing.includes(viewerId)) return fail(403, "You're not playing in this match.")
  if (playing.includes(subId)) return fail(400, "They're already playing in this match.")
  const ps = await profilesOf(admin, [viewerId, subId])
  if (!ps.get(subId) || isDeleted(ps.get(subId))) return fail(400, "That player can't be found.")
  const { data: bk } = await admin.from('bookings').select('user_id').eq('id', m.booking_id).maybeSingle()
  if (bk?.user_id === viewerId) await admin.from('bookings').update({ user_id: subId }).eq('id', m.booking_id)
  else await admin.from('booking_splits').update({ user_id: subId, replaced_user_id: viewerId, replaced_at: new Date(nowMs).toISOString() }).eq('booking_id', m.booking_id).eq('user_id', viewerId)
  const regular = regulars.includes(viewerId) ? viewerId : Object.keys(subs).find(k => subs[k] === viewerId)!
  await admin.from('league_matches').update({ subs: { ...subs, [regular]: subId } }).eq('id', m.id)
  const lg = m.leagues as any
  await postUpdate(admin, m.booking_id, `${first(ps.get(subId))} is standing in for ${first(ps.get(viewerId))}`)
  await tell(admin, [subId], 'league_sub', `You're playing in ${lg?.name ?? 'a league'} match`, `${first(ps.get(viewerId))} asked you to stand in: ${dayLabel(m.date)}, ${fmtClock(m.start_time)}. It's in My bookings.`, `/chat/${m.booking_id}`)
  return { ok: true }
}

// Hourly: matches not played by the Monday after become draws, and leagues with nothing left to play finish.
export async function leagueJobs(admin: any, nowMs = Date.now()): Promise<{ draws: number }> {
  try {
    const { data: open, error } = await admin.from('league_matches').select('id, date, league_id, leagues(venue_slug, status)').is('winner', null).limit(500)
    if (error) return { draws: 0 }
    let draws = 0
    const touched = new Set<string>()
    for (const m of (open ?? []) as any[]) {
      if (m.leagues?.status !== 'running') continue
      if (drawAfter(m.date) > venueClock(m.leagues.venue_slug, nowMs).date) continue
      await admin.from('league_matches').update({ winner: 'draw', decided_at: new Date(nowMs).toISOString() }).eq('id', m.id).is('winner', null)
      draws++; touched.add(m.league_id)
    }
    for (const id of Array.from(touched)) await finishIfDone(admin, id)
    return { draws }
  } catch { return { draws: 0 } }
}

// ---- Reading ---------------------------------------------------------------------------------------------------

export type LeagueCard = { /** 'Wed' */ day: string; startsOn: string; id: string; name: string; club: string; when: string; status: string; entry: string | null; pairs: number; mine: boolean }

export async function listLeagues(admin: any, viewerId: string): Promise<{ ok: true; leagues: LeagueCard[] } | Fail> {
  const { data, error } = await admin.from('leagues').select('id, name, venue_slug, night, start_time, starts_on, status, entry_cents').neq('status', 'cancelled').order('starts_on', { ascending: false }).limit(60)
  if (missingTable(error)) return NOT_ON
  const ids = ((data ?? []) as any[]).map(l => l.id)
  const { data: teams } = ids.length ? await admin.from('league_teams').select('league_id, player1, player2, status').in('league_id', ids).neq('status', 'withdrawn') : { data: [] }
  return {
    ok: true,
    leagues: ((data ?? []) as any[]).map(l => {
      const ts = ((teams ?? []) as any[]).filter(t => t.league_id === l.id)
      return {
        id: l.id, name: l.name, club: getVenue(l.venue_slug).name, day: DAYS[l.night].slice(0, 3), startsOn: l.starts_on, when: `${DAYS[l.night]}s · ${fmtClock(l.start_time)} · from ${dayLabel(l.starts_on)}`,
        status: l.status, entry: l.entry_cents ? formatPrice(l.entry_cents / 100, currencyForVenueSlug(l.venue_slug)) : null,
        pairs: ts.filter(t => t.status === 'paid').length, mine: ts.some(t => t.player1 === viewerId || t.player2 === viewerId),
      }
    }),
  }
}

export type LeagueMatch = { id: string; round: number; date: string; day: string; time: string; court: string; team1: string; team2: string; winner: string | null; bookingId: string | null; mine: boolean }
export type LeagueView = {
  id: string; name: string; club: string; venueSlug: string; when: string; /** 'Wed' */ night: string; /** '6:00 pm to 9:00 pm' */ hours: string; startsOn: string; status: string; entry: string | null; free: boolean
  divisionSize: number; canRun: boolean
  me: { teamId: string | null; partner: string | null; paid: boolean; /** The one who entered the pair, so the one who pays. */ payer: boolean }
  entered: { id: string; pair: string; paid: boolean }[]
  divisions: { n: number; table: (Row & { pair: string; mine: boolean })[]; rounds: { round: number; day: string; matches: LeagueMatch[] }[] }[]
  next: (LeagueMatch & { vs: string }) | null
  rounds: number; currentRound: number; /** Matches decided, and in all. */ decided: number; matches: number
}

export async function viewLeague(admin: any, viewerId: string, caller: TeamCaller | null, leagueId: string, nowMs = Date.now()): Promise<{ ok: true; view: LeagueView } | Fail> {
  if (!isId(leagueId)) return fail(404, "That league can't be found.")
  const { data: lg, error } = await admin.from('leagues').select('*').eq('id', leagueId).maybeSingle()
  if (missingTable(error)) return NOT_ON
  if (!lg || lg.status === 'cancelled') return fail(404, "That league can't be found.")
  const [{ data: teamRows }, { data: matchRows }, { data: courtRows }] = await Promise.all([
    admin.from('league_teams').select('id, player1, player2, status, division, created_at').eq('league_id', leagueId).neq('status', 'withdrawn').order('created_at'),
    admin.from('league_matches').select('*').eq('league_id', leagueId).order('date').order('start_time'),
    admin.from('courts').select('id, name').in('id', lg.court_ids ?? []),
  ])
  const teams = ((teamRows ?? []) as any[]).filter(t => !stale(t, nowMs) || t.player1 === viewerId), matches = (matchRows ?? []) as any[]
  const ps = await profilesOf(admin, teams.flatMap(t => [t.player1, t.player2]))
  const cn = new Map(((courtRows ?? []) as any[]).map(c => [c.id, c.name]))
  const pair = (t: any) => (t ? `${t.player1 === viewerId ? 'You' : first(ps.get(t.player1))} & ${t.player2 === viewerId ? 'you' : first(ps.get(t.player2))}` : 'Pair')
  const byId = new Map(teams.map(t => [t.id as string, t]))
  const mine = teams.find(t => t.player1 === viewerId || t.player2 === viewerId)
  const isMine = (m: any) => {
    if (!mine) return Object.values(m.subs ?? {}).includes(viewerId)
    return m.team1 === mine.id || m.team2 === mine.id
  }
  const asMatch = (m: any): LeagueMatch => ({
    id: m.id, round: m.round, date: m.date, day: dayLabel(m.date), time: fmtClock(m.start_time), court: cn.get(m.court_id) ?? 'Court',
    team1: pair(byId.get(m.team1)), team2: pair(byId.get(m.team2)), winner: m.winner, bookingId: m.booking_id, mine: isMine(m),
  })
  const divNums = Array.from(new Set(teams.map(t => t.division).filter((d: any) => d != null))).sort((a: any, b: any) => a - b) as number[]
  const divisions = divNums.map(n => {
    const ts = teams.filter(t => t.division === n)
    const ms = matches.filter(m => m.division === n)
    const table = standings(ts.map(t => t.id), ms).map(r => ({ ...r, pair: pair(byId.get(r.team)), mine: r.team === mine?.id }))
    const roundNums = Array.from(new Set(ms.map(m => m.round))).sort((a, b) => a - b)
    return { n, table, rounds: roundNums.map(r => { const rm = ms.filter(m => m.round === r); return { round: r, day: rm[0] ? dayLabel(rm[0].date) : '', matches: rm.map(asMatch) } }) }
  })
  const today = venueClock(lg.venue_slug, nowMs).date
  const nextRow = matches.find(m => !m.winner && m.date >= today && isMine(m))
  let next: LeagueView['next'] = null
  if (nextRow) {
    const lm = asMatch(nextRow)
    const vsTeam = mine && nextRow.team1 === mine.id ? byId.get(nextRow.team2) : byId.get(nextRow.team1)
    next = { ...lm, vs: pair(vsTeam) }
  }
  const rounds = Math.max(0, ...matches.map(m => m.round))
  const currentRound = matches.find(m => m.date >= today)?.round ?? rounds
  return {
    ok: true,
    view: {
      id: lg.id, name: lg.name, club: getVenue(lg.venue_slug).name, venueSlug: lg.venue_slug,
      when: `${DAYS[lg.night]}s · ${fmtClock(lg.start_time)} – ${fmtClock(lg.end_time)}`, night: DAYS[lg.night].slice(0, 3), hours: `${fmtClock(lg.start_time)} to ${fmtClock(lg.end_time)}`, startsOn: dayLabel(lg.starts_on), status: lg.status,
      entry: lg.entry_cents ? formatPrice(lg.entry_cents / 100, currencyForVenueSlug(lg.venue_slug)) : null, free: lg.entry_cents === 0,
      divisionSize: lg.division_size, canRun: canRun(caller, lg.venue_slug),
      me: { teamId: mine?.id ?? null, partner: mine ? first(ps.get(mine.player1 === viewerId ? mine.player2 : mine.player1)) : null, paid: mine?.status === 'paid', payer: mine?.player1 === viewerId },
      entered: teams.map(t => ({ id: t.id, pair: pair(t), paid: t.status === 'paid' })),
      divisions, next, rounds, currentRound, decided: matches.filter(m => m.winner).length, matches: matches.length,
    },
  }
}
