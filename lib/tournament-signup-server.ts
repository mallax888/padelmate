import { withLink } from '@/lib/notify-links'
// Server-only: tournament sign-ups. Players join and pay (Stripe, to the club, like a court booking), wait on a list
// when it's full, leave (refunded in full before the club's cut-off), and the organiser removes, messages or cancels.
// Quietly "not switched on" until the 075 database change has been run.
import { getVenue } from '@/lib/venues'
import { venueInstant, timezoneForVenueSlug } from '@/lib/timezone'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { sendPushToUser } from '@/lib/push'
import { createCheckout, paymentTarget } from '@/lib/club-payments'
import { refundIntent } from '@/lib/cancellation'
import { canManage, type Caller } from '@/lib/tournament-server'
import { fmtClock } from '@/lib/clock'
import { formatDate } from '@/lib/utils'
import { isRotationFormat } from '@/lib/tournament-formats'
import { PAY_HOLD_MINUTES, fullRefund, gotASpot, holdsSpot, offerEnds, refundUntil, refundWord, signupState, spotsLeft, spotsTaken, validSignup, waitPosition, waitingList, type Entry, type SignupSettings } from '@/lib/tournament-signup'

type Fail = { error: string; status: number }
const fail = (status: number, error: string): Fail => ({ status, error })
const NOT_ON: Fail = fail(503, "Tournament sign-ups aren't switched on yet. Run the 075 database change first.")
const isId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)
const first = (p: any) => ((p?.nickname ?? p?.full_name ?? '') as string).trim().split(' ')[0] || 'Player'

async function tell(admin: any, ids: string[], type: string, title: string, message: string, url: string) {
  for (const id of Array.from(new Set(ids.filter(Boolean)))) {
    try { await admin.from('notifications').insert({ user_id: id, type: url.startsWith('/') ? withLink(type, url) : type, message: message.slice(0, 500) }) } catch { /* best effort */ }
    await sendPushToUser(admin, id, { title, body: message.slice(0, 140), url }).catch(() => null)
  }
}

export function settingsOf(t: any): SignupSettings {
  return { signupOpen: !!t.signup_open, entryCents: t.entry_cents ?? 0, maxPlayers: t.max_players ?? null, closesAt: t.signup_closes_at ?? null, refundHours: t.refund_hours ?? 24, membersOnly: !!t.members_only, waitlist: t.waitlist !== false, prizes: t.prizes ?? null }
}
export const startMsOf = (t: any): number => venueInstant(t.date, (t.start_time ?? '00:00').slice(0, 5), timezoneForVenueSlug(t.venue_slug)).getTime()

async function load(admin: any, tid: string) {
  const { data: t } = await admin.from('tournaments').select('*').eq('id', tid).maybeSingle()
  if (!t) return null
  const { data: entries, error } = await admin.from('tournament_entries').select('*').eq('tournament_id', tid).order('created_at')
  if (error) return { t, entries: null as Entry[] | null, roster: 0, rosterRows: [] as any[] }
  const { data: roster } = await admin.from('tournament_players').select('id, player_id, guest_name').eq('tournament_id', tid)
  return { t, entries: (entries ?? []) as (Entry & any)[], roster: (roster ?? []).length, rosterRows: (roster ?? []) as any[] }
}

// ---- What a player (or the organiser) sees ------------------------------------------------------------------

export type SignupView = {
  on: boolean; state: 'open' | 'closed' | 'off'; settings: SignupSettings; price: string | null
  taken: number; left: number | null; whoIn: { initials: string; name: string }[]; whoInCount: number
  refundText: string; startsText: string; mine: null | { id: string; status: string; position: number | null; offeredUntil: string | null; fullRefund: boolean }
  manage: boolean; entries?: { id: string; name: string; status: string; amount: string | null; created: string }[]; desk?: string[]; takenMoney?: string; waitingCount: number
  status: string; cancelledReason: string | null
}

export async function signupView(admin: any, tid: string, viewerId: string | null, manage: boolean, nowMs = Date.now(), /** false: a manager who doesn't see the money. */ money = true): Promise<SignupView | null> {
  if (!isId(tid)) return null
  const L = await load(admin, tid)
  if (!L) return null
  const { t, entries } = L
  const settings = settingsOf(t)
  const cur = currencyForVenueSlug(t.venue_slug)
  const base: Omit<SignupView, 'on'> = {
    state: entries ? signupState(settings, t.status, nowMs) : 'off', settings, price: settings.entryCents > 0 ? formatPrice(settings.entryCents / 100, cur) : null,
    taken: 0, left: null, whoIn: [], whoInCount: 0, refundText: '', startsText: '', mine: null, manage, waitingCount: 0, status: t.status, cancelledReason: t.cancelled_reason ?? null,
  }
  if (!entries) return { on: false, ...base }
  const ids = L.rosterRows.map(r => r.player_id).filter(Boolean)
  const userIds = Array.from(new Set([...ids, ...entries.map(e => e.user_id)]))
  const { data: ps } = userIds.length ? await admin.from('profiles').select('id, full_name, nickname').in('id', userIds) : { data: [] }
  const prof = new Map(((ps ?? []) as any[]).map(p => [p.id, p]))
  const nameOf = (r: any) => (r.player_id ? first(prof.get(r.player_id)) : (r.guest_name ?? 'Guest').split(' ')[0])
  const startMs = startMsOf(t)
  const taken = spotsTaken(L.roster, entries, nowMs)
  const mineE = viewerId ? entries.find(e => e.user_id === viewerId && ['paying', 'paid', 'waiting', 'offered'].includes(e.status)) : null
  // Someone who is in keeps the refund time they signed up under, even if the club changes it.
  const refundHours: number = (mineE && ['paying', 'paid'].includes(mineE.status) ? mineE.refund_hours : null) ?? settings.refundHours
  const onRoster = viewerId ? L.rosterRows.some(r => r.player_id === viewerId) : false
  const view: SignupView = {
    ...base, on: true, taken, left: spotsLeft(settings.maxPlayers, taken),
    whoIn: L.rosterRows.slice(0, 7).map(r => { const n = nameOf(r); return { name: n, initials: n.slice(0, 2).toUpperCase() } }), whoInCount: L.roster,
    refundText: refundHours === 0 ? 'Full refund until play starts' : `Full refund until ${formatDate(new Date(refundUntil(startMs, refundHours)).toISOString().slice(0, 10))}${t.start_time ? `, ${fmtClock(new Date(refundUntil(startMs, refundHours)).toLocaleTimeString('en-GB', { timeZone: timezoneForVenueSlug(t.venue_slug), hour: '2-digit', minute: '2-digit' }))}` : ''} (${refundWord(refundHours).toLowerCase()})`,
    startsText: `${formatDate(t.date)}${t.start_time ? ` · ${fmtClock(t.start_time)}` : ''}`,
    mine: mineE ? { id: mineE.id, status: mineE.status, position: mineE.status === 'waiting' ? waitPosition(entries, viewerId!) : null, offeredUntil: mineE.offered_until ?? null, fullRefund: fullRefund(startMs, refundHours, nowMs) }
      : onRoster ? { id: '', status: 'paid', position: null, offeredUntil: null, fullRefund: false } : null,
    waitingCount: waitingList(entries).length,
  }
  if (manage) {
    view.entries = entries.filter(e => ['paying', 'paid', 'waiting', 'offered'].includes(e.status) && (e.status !== 'paying' || nowMs - Date.parse(e.created_at) < PAY_HOLD_MINUTES * 60000))
      .map(e => ({ id: e.id, name: ((prof.get(e.user_id)?.full_name ?? first(prof.get(e.user_id))) as string), status: e.status, amount: money && e.amount_cents ? formatPrice(e.amount_cents / 100, cur) : null, created: e.created_at }))
    const paidUsers = new Set(entries.filter(e => e.status === 'paid').map(e => e.user_id))
    view.desk = L.rosterRows.filter(r => !r.player_id || !paidUsers.has(r.player_id)).map(r => (r.player_id ? (prof.get(r.player_id)?.full_name ?? nameOf(r)) : (r.guest_name ?? 'Guest')))
    if (money) view.takenMoney = formatPrice(entries.filter(e => e.status === 'paid').reduce((s, e) => s + (e.amount_cents ?? 0), 0) / 100, cur)
  }
  return view
}

// ---- Joining -------------------------------------------------------------------------------------------------

async function addToRoster(admin: any, t: any, entry: any, paymentId?: string | null): Promise<void> {
  const { data: has } = await admin.from('tournament_players').select('id').eq('tournament_id', t.id).eq('player_id', entry.user_id).maybeSingle()
  const row = has ?? (await admin.from('tournament_players').insert({ tournament_id: t.id, player_id: entry.user_id }).select('id').single()).data
  // amount: what they paid. Someone who came off the waiting list was entered at $0 while waiting.
  await admin.from('tournament_entries').update({ status: 'paid', paid_at: new Date().toISOString(), tournament_player_id: row?.id ?? null, amount_cents: entry.amount_cents || t.entry_cents || 0, ...(paymentId ? { stripe_payment_id: paymentId } : {}) }).eq('id', entry.id)
}

async function checkout(admin: any, t: any, entry: any, viewerId: string, appUrl: string): Promise<string | undefined> {
  const venue = getVenue(t.venue_slug)
  const { data: me } = await admin.from('profiles').select('full_name, nickname').eq('id', viewerId).maybeSingle()
  const target = await paymentTarget(admin, t.venue_slug, t.entry_cents)
  const session = await createCheckout({
    payment_method_types: ['card'],
    line_items: [{ price_data: { currency: currencyForVenueSlug(t.venue_slug), product_data: { name: `${t.name} entry`, description: `${first(me)} · ${venue.name} · ${formatDate(t.date)}` }, unit_amount: t.entry_cents }, quantity: 1 }],
    mode: 'payment',
    success_url: `${appUrl}/tournaments/${t.id}?joined=1`,
    cancel_url: `${appUrl}/tournaments/${t.id}`,
    metadata: { type: 'tournament_entry', entryId: entry.id, userId: viewerId },
  }, target)
  // amount: what this page charges, should the fee have changed since they joined.
  await admin.from('tournament_entries').update({ stripe_session_id: session.id, amount_cents: t.entry_cents }).eq('id', entry.id)
  return session.url ?? undefined
}

export async function joinTournament(admin: any, viewerId: string, tid: string, appUrl: string, nowMs = Date.now()): Promise<{ ok: true; url?: string; joined?: boolean; waiting?: number } | Fail> {
  if (!isId(tid)) return fail(404, "That tournament can't be found.")
  const L = await load(admin, tid)
  if (!L) return fail(404, "That tournament can't be found.")
  if (!L.entries) return NOT_ON
  const { t } = L
  const s = settingsOf(t)
  const state = signupState(s, t.status, nowMs)
  if (state !== 'open') return fail(400, state === 'off' ? "This tournament isn't taking sign-ups." : 'Sign-ups for this tournament have closed.')
  if (L.rosterRows.some(r => r.player_id === viewerId)) return fail(400, "You're already in this tournament.")
  // Back to pay after their hold ran out, with nothing left: they start again, on the waiting list.
  const old = L.entries.find(e => e.user_id === viewerId && e.status === 'paying' && !holdsSpot(e, nowMs))
  if (old && spotsLeft(s.maxPlayers, spotsTaken(L.roster, L.entries, nowMs)) === 0) {
    await admin.from('tournament_entries').update({ status: 'lapsed', ended_at: new Date(nowMs).toISOString() }).eq('id', old.id).eq('status', 'paying')
    old.status = 'lapsed'
  }
  if (L.entries.some(e => e.user_id === viewerId && ['paying', 'waiting', 'offered'].includes(e.status))) {
    const mine = L.entries.find(e => e.user_id === viewerId && ['paying', 'waiting', 'offered'].includes(e.status))!
    if (mine.status === 'paying' && t.entry_cents === 0) { await addToRoster(admin, t, mine); return { ok: true, joined: true } } // free since they started
    if (mine.status === 'paying' && t.entry_cents > 0) { try { return { ok: true, url: await checkout(admin, t, mine, viewerId, appUrl) } } catch (err: any) { return fail(500, err?.message ?? 'Could not open the payment.') } }
    return fail(400, mine.status === 'waiting' ? "You're already on the waiting list." : 'A spot is being held for you: take it from this page.')
  }
  if (s.membersOnly) {
    // A plan belongs to the member's home club (lib/plan-rules.ts), so one from another club doesn't count here.
    const { data: p } = await admin.from('profiles').select('membership_tier, home_venue_slug').eq('id', viewerId).maybeSingle()
    if (!p?.membership_tier || p.membership_tier === 'casual' || p.home_venue_slug !== t.venue_slug) return fail(403, `This tournament is for ${getVenue(t.venue_slug).name} members.`)
  }
  // Clear out any old entry of ours (left, lapsed…) is fine: the one-live-entry rule only counts live ones.
  const left = spotsLeft(s.maxPlayers, spotsTaken(L.roster, L.entries, nowMs))
  if (left === 0) {
    if (!s.waitlist) return fail(400, 'This tournament is full.')
    const { error } = await admin.from('tournament_entries').insert({ tournament_id: tid, user_id: viewerId, status: 'waiting', amount_cents: 0 })
    if (error) return fail(400, "You're already on the list.")
    const fresh = await load(admin, tid)
    return { ok: true, waiting: waitPosition(fresh?.entries ?? [], viewerId) ?? 1 }
  }
  const free = t.entry_cents === 0
  const { data: entry, error } = await admin.from('tournament_entries').insert({ tournament_id: tid, user_id: viewerId, status: free ? 'paid' : 'paying', amount_cents: t.entry_cents }).select('*').single()
  if (error || !entry) return fail(400, "You're already signed up.")
  // Several people taking the last spots at the same moment: they go to whoever joined first, and the rest wait. The short
  // pause lets everyone who joined just before this be counted.
  if (s.maxPlayers != null) await new Promise(r => setTimeout(r, 250))
  const again = s.maxPlayers != null ? await load(admin, tid) : null
  if (again?.entries && !gotASpot(s.maxPlayers, entry, again.rosterRows.map(r => r.player_id), again.entries, nowMs)) {
    if (s.waitlist) { await admin.from('tournament_entries').update({ status: 'waiting', amount_cents: 0 }).eq('id', entry.id); return { ok: true, waiting: waitPosition((await load(admin, tid))?.entries ?? [], viewerId) ?? 1 } }
    await admin.from('tournament_entries').delete().eq('id', entry.id)
    return fail(400, 'This tournament just filled up.')
  }
  if (free) { await addToRoster(admin, t, entry); return { ok: true, joined: true } }
  try { return { ok: true, url: await checkout(admin, t, entry, viewerId, appUrl) } } catch (err: any) {
    await admin.from('tournament_entries').delete().eq('id', entry.id)
    return fail(500, err?.message ?? 'Could not open the payment. Try again.')
  }
}

// A held waiting-list spot: pay for it (or take it, if free).
export async function takeOffer(admin: any, viewerId: string, tid: string, appUrl: string, nowMs = Date.now()): Promise<{ ok: true; url?: string; joined?: boolean } | Fail> {
  const L = await load(admin, tid)
  if (!L) return fail(404, "That tournament can't be found.")
  if (!L.entries) return NOT_ON
  const e = L.entries.find(x => x.user_id === viewerId && x.status === 'offered')
  if (!e || !e.offered_until || Date.parse(e.offered_until) <= nowMs) return fail(400, 'That spot is no longer held for you.')
  if (L.t.entry_cents === 0) { await addToRoster(admin, L.t, e); return { ok: true, joined: true } }
  try { return { ok: true, url: await checkout(admin, L.t, e, viewerId, appUrl) } } catch (err: any) { return fail(500, err?.message ?? 'Could not open the payment.') }
}

// Paid (Stripe webhook). Only the first delivery adds them. The money goes back if they had already paid, had left or been
// taken off, the tournament was cancelled or has been drawn, or the spot went to someone else while they paid.
export async function markTournamentEntryPaid(admin: any, entryId: string, paymentId: string | null): Promise<void> {
  const { data: e } = await admin.from('tournament_entries').select('*').eq('id', entryId).maybeSingle()
  if (e && paymentId && e.stripe_payment_id === paymentId) return // told twice about the same payment
  const { data: t } = e ? await admin.from('tournaments').select('*').eq('id', e.tournament_id).maybeSingle() : { data: null }
  if (!e || !t) { if (paymentId) await refundIntent(paymentId, `tournament-entry-${entryId}`); return }
  const L = await load(admin, t.id), nowMs = Date.now()
  const taken = spotsTaken(L?.roster ?? 0, (L?.entries ?? []).filter(x => x.id !== e.id), nowMs)
  const onList = !!L?.rosterRows.some(r => r.player_id === e.user_id)
  const why = e.status === 'paid' ? `Your entry in ${t.name} was already paid for`
    : onList ? `The club had already added you to ${t.name}, so there was nothing to pay`
    : t.status === 'cancelled' ? `${t.name} was cancelled before your payment went through`
    : ['left', 'removed', 'refunded'].includes(e.status) ? `You were no longer signed up for ${t.name} when your payment went through`
    // Americano and Mexicano take late arrivals; anything with a draw doesn't.
    : t.status !== 'draft' && !(t.status === 'in_progress' && isRotationFormat(t.format)) ? `${t.name} had already started when your payment went through`
    : t.max_players != null && taken >= t.max_players ? `The last spot in ${t.name} went before your payment did` : null
  if (why) {
    const back = paymentId ? await refundIntent(paymentId, `tournament-entry-${e.id}-${paymentId}`) : false
    if (e.status !== 'paid') await admin.from('tournament_entries').update({ stripe_payment_id: paymentId, status: back ? 'refunded' : 'removed', ended_at: new Date(nowMs).toISOString() }).eq('id', e.id)
    await tell(admin, [e.user_id], 'tournament_refunded', back ? 'Refunded' : 'About your payment', `${why}. ${e.status === 'paid' ? 'Your second payment' : 'Your payment'} ${back ? 'is being refunded in full to your card.' : 'needs to come back to you. We will be in touch.'}`, `/tournaments/${t.id}`)
    return
  }
  await addToRoster(admin, t, e, paymentId)
  await tell(admin, [e.user_id], 'tournament_joined', `You're in ${t.name}`, `You're in ${t.name} at ${getVenue(t.venue_slug).name}, ${formatDate(t.date)}${t.start_time ? ` at ${fmtClock(t.start_time)}` : ''}. See you on court!`, `/tournaments/${t.id}`)
}

// ---- The waiting list ----------------------------------------------------------------------------------------

// Spots free and people waiting: offer the next spot (held for two hours). Free tournaments just add them.
export async function offerNext(admin: any, tid: string, nowMs = Date.now()): Promise<number> {
  let offered = 0
  for (let guard = 0; guard < 50; guard++) {
    const L = await load(admin, tid)
    if (!L?.entries) return offered
    const { t } = L
    if (signupState(settingsOf(t), t.status, nowMs) !== 'open') return offered
    if (spotsLeft(t.max_players ?? null, spotsTaken(L.roster, L.entries, nowMs)) === 0) return offered
    const next = waitingList(L.entries)[0]
    if (!next) return offered
    if (t.entry_cents === 0) {
      await addToRoster(admin, t, next)
      await tell(admin, [next.user_id], 'tournament_joined', `You're in ${t.name}`, `A spot opened in ${t.name} and you're in. See you on court!`, `/tournaments/${t.id}`)
    } else {
      const until = offerEnds(nowMs, t.signup_closes_at ? Date.parse(t.signup_closes_at) : null, startMsOf(t))
      await admin.from('tournament_entries').update({ status: 'offered', offered_until: new Date(until).toISOString() }).eq('id', next.id)
      const by = new Date(until).toLocaleTimeString('en-GB', { timeZone: timezoneForVenueSlug(t.venue_slug), hour: '2-digit', minute: '2-digit' })
      await tell(admin, [next.user_id], 'tournament_offer', `A spot opened in ${t.name}`, `A spot opened in ${t.name}. It's held for you until ${fmtClock(by)}: pay ${formatPrice(t.entry_cents / 100, currencyForVenueSlug(t.venue_slug))} to take it.`, `/tournaments/${t.id}`)
    }
    offered++
  }
  return offered
}

// ---- Leaving -------------------------------------------------------------------------------------------------

export async function leaveTournament(admin: any, viewerId: string, tid: string, nowMs = Date.now()): Promise<{ ok: true; refunded: boolean } | Fail> {
  const L = await load(admin, tid)
  if (!L) return fail(404, "That tournament can't be found.")
  if (!L.entries) return NOT_ON
  const { t } = L
  const e = L.entries.find(x => x.user_id === viewerId && ['paying', 'paid', 'waiting', 'offered'].includes(x.status))
  if (!e) return fail(404, "You're not signed up for this tournament.")
  const now = new Date(nowMs).toISOString()
  if (e.status !== 'paid') {
    await admin.from('tournament_entries').update({ status: 'left', ended_at: now }).eq('id', e.id)
    await offerNext(admin, tid, nowMs)
    return { ok: true, refunded: false }
  }
  if (t.status !== 'draft') return fail(400, 'The tournament has started. Ask the club if you need to drop out.')
  const refund = fullRefund(startMsOf(t), e.refund_hours ?? t.refund_hours ?? 24, nowMs) && e.amount_cents > 0 && !!e.stripe_payment_id
  const refunded = refund ? await refundIntent(e.stripe_payment_id, `tournament-entry-${e.id}`) : false
  await admin.from('tournament_entries').update({ status: refunded ? 'refunded' : 'left', ended_at: now }).eq('id', e.id)
  if (e.tournament_player_id) await admin.from('tournament_players').delete().eq('id', e.tournament_player_id)
  else await admin.from('tournament_players').delete().eq('tournament_id', tid).eq('player_id', viewerId)
  await offerNext(admin, tid, nowMs)
  return { ok: true, refunded }
}

// ---- The organiser -------------------------------------------------------------------------------------------

async function managed(admin: any, caller: Caller, tid: string) {
  const L = await load(admin, tid)
  if (!L) return fail(404, "That tournament can't be found.")
  if (!canManage(caller, L.t)) return fail(403, 'Only the club team can do that.')
  if (!L.entries) return NOT_ON
  return L
}

export async function updateSignup(admin: any, caller: Caller, tid: string, raw: any, nowMs = Date.now()): Promise<{ ok: true } | Fail> {
  const L = await managed(admin, caller, tid)
  if ('error' in L) return L
  if (L.t.status !== 'draft') return fail(400, 'Sign-ups can only change before the tournament starts.')
  const v = validSignup(raw)
  if ('error' in v) return fail(400, v.error)
  const startTime = typeof raw?.startTime === 'string' && /^\d{2}:\d{2}$/.test(raw.startTime) ? raw.startTime : undefined
  const { error } = await admin.from('tournaments').update({
    signup_open: v.value.signupOpen, entry_cents: v.value.entryCents, max_players: v.value.maxPlayers, signup_closes_at: v.value.closesAt,
    refund_hours: v.value.refundHours, members_only: v.value.membersOnly, waitlist: v.value.waitlist, prizes: v.value.prizes, ...(startTime ? { start_time: startTime } : {}),
  }).eq('id', tid)
  if (error) return fail(500, 'Could not save. Please try again.')
  await offerNext(admin, tid, nowMs)
  return { ok: true }
}

export async function removeEntry(admin: any, caller: Caller, tid: string, entryId: unknown, nowMs = Date.now()): Promise<{ ok: true; refunded: boolean } | Fail> {
  const L = await managed(admin, caller, tid)
  if ('error' in L) return L
  const e = L.entries!.find(x => x.id === entryId && ['paying', 'paid', 'waiting', 'offered'].includes(x.status))
  if (!e) return fail(404, "That entry can't be found.")
  if (e.status === 'paid' && L.t.status !== 'draft') return fail(400, 'The tournament has started; players are in the rounds now.')
  const refunded = e.status === 'paid' && e.amount_cents > 0 && e.stripe_payment_id ? await refundIntent(e.stripe_payment_id, `tournament-entry-${e.id}`) : false
  await admin.from('tournament_entries').update({ status: refunded ? 'refunded' : 'removed', ended_at: new Date(nowMs).toISOString() }).eq('id', e.id)
  if (e.status === 'paid') {
    if (e.tournament_player_id) await admin.from('tournament_players').delete().eq('id', e.tournament_player_id)
    else await admin.from('tournament_players').delete().eq('tournament_id', tid).eq('player_id', e.user_id)
  }
  await tell(admin, [e.user_id], 'tournament_removed', `Removed from ${L.t.name}`, `The club removed you from ${L.t.name}.${refunded ? ` Your ${formatPrice(e.amount_cents / 100, currencyForVenueSlug(L.t.venue_slug))} has been refunded in full.` : ''}`, `/tournaments/${tid}`)
  await offerNext(admin, tid, nowMs)
  return { ok: true, refunded }
}

// The club changed the list of players by hand. Someone taken off who had paid online is refunded and told; someone added
// who was waiting, or on the payment page, is simply in (a payment that still comes through goes back, above).
export async function rosterChanged(admin: any, t: { id: string; name: string; venue_slug: string }, playerId: string, change: 'added' | 'removed', nowMs = Date.now()): Promise<void> {
  const { data: es, error } = await admin.from('tournament_entries').select('*').eq('tournament_id', t.id).eq('user_id', playerId).in('status', ['paying', 'paid', 'waiting', 'offered'])
  if (error) return // before database change 075
  for (const e of (es ?? []) as any[]) {
    if (change === 'added') { await admin.from('tournament_entries').update({ status: 'left', ended_at: new Date(nowMs).toISOString() }).eq('id', e.id).neq('status', 'paid'); continue }
    if (e.status !== 'paid') continue
    const refunded = e.amount_cents > 0 && e.stripe_payment_id ? await refundIntent(e.stripe_payment_id, `tournament-entry-${e.id}`) : false
    await admin.from('tournament_entries').update({ status: refunded ? 'refunded' : 'removed', ended_at: new Date(nowMs).toISOString() }).eq('id', e.id)
    await tell(admin, [playerId], 'tournament_removed', `Removed from ${t.name}`, `The club removed you from ${t.name}.${refunded ? ` Your ${formatPrice(e.amount_cents / 100, currencyForVenueSlug(t.venue_slug))} has been refunded in full.` : ''}`, `/tournaments/${t.id}`)
  }
  if (change === 'removed') await offerNext(admin, t.id, nowMs)
}

export async function cancelTournament(admin: any, caller: Caller, tid: string, reason: unknown, nowMs = Date.now()): Promise<{ ok: true; refunded: number; failed: number } | Fail> {
  const L = await managed(admin, caller, tid)
  if ('error' in L) return L
  if (L.t.status === 'completed' || L.t.status === 'cancelled') return fail(400, 'This tournament is already finished.')
  const why = typeof reason === 'string' ? reason.trim().slice(0, 140) : ''
  let refunded = 0, failed = 0
  const live = L.entries!.filter(e => ['paying', 'paid', 'waiting', 'offered'].includes(e.status))
  for (const e of live) {
    if (e.status === 'paid' && e.amount_cents > 0 && e.stripe_payment_id) { (await refundIntent(e.stripe_payment_id, `tournament-entry-${e.id}`)) ? refunded++ : failed++ }
    await admin.from('tournament_entries').update({ status: e.status === 'paid' && e.amount_cents > 0 ? 'refunded' : 'left', ended_at: new Date(nowMs).toISOString() }).eq('id', e.id)
  }
  await admin.from('tournaments').update({ status: 'cancelled', signup_open: false, cancelled_reason: why || null }).eq('id', tid)
  const people = [...live.map(e => e.user_id), ...L.rosterRows.map(r => r.player_id).filter(Boolean)]
  await tell(admin, people, 'tournament_cancelled', `${L.t.name} is cancelled`, `${L.t.name} on ${formatDate(L.t.date)} has been cancelled${why ? ` (${why})` : ''}.${L.t.entry_cents > 0 ? ' Everyone who paid is refunded in full.' : ''}`, `/tournaments/${tid}`)
  return { ok: true, refunded, failed }
}

export async function messageEntrants(admin: any, caller: Caller, tid: string, text: unknown): Promise<{ ok: true; sent: number } | Fail> {
  const L = await managed(admin, caller, tid)
  if ('error' in L) return L
  const body = typeof text === 'string' ? text.trim().slice(0, 400) : ''
  if (!body) return fail(400, 'Write a message first.')
  const people = Array.from(new Set([...L.rosterRows.map(r => r.player_id).filter(Boolean), ...L.entries!.filter(e => ['waiting', 'offered'].includes(e.status)).map(e => e.user_id)]))
  await tell(admin, people, 'tournament_message', L.t.name, `${L.t.name}: ${body}`, `/tournaments/${tid}`)
  return { ok: true, sent: people.length }
}

// ---- The 15-minute job ---------------------------------------------------------------------------------------

// Offers that ran out go to the next person; payments never finished let their spot go; a reminder the day before.
export async function signupJobs(admin: any, nowMs = Date.now()): Promise<{ lapsed: number; offered: number; reminded: number } | null> {
  const probe = await admin.from('tournament_entries').select('id').limit(1)
  if (probe.error) return null
  const now = new Date(nowMs).toISOString()
  const { data: gone } = await admin.from('tournament_entries').select('id, tournament_id, status, offered_until, created_at').in('status', ['offered', 'paying'])
  const lapse = ((gone ?? []) as any[]).filter(e => (e.status === 'offered' ? Date.parse(e.offered_until ?? 0) <= nowMs : nowMs - Date.parse(e.created_at) > 2 * PAY_HOLD_MINUTES * 60000))
  for (const e of lapse) await admin.from('tournament_entries').update({ status: 'lapsed', ended_at: now }).eq('id', e.id).eq('status', e.status)
  let offered = 0
  const open = Array.from(new Set(((gone ?? []) as any[]).map(e => e.tournament_id)))
  const { data: waitingT } = await admin.from('tournament_entries').select('tournament_id').eq('status', 'waiting')
  for (const tid of Array.from(new Set([...open, ...((waitingT ?? []) as any[]).map(w => w.tournament_id)]))) offered += await offerNext(admin, tid, nowMs)
  // The day before: a reminder for everyone in.
  let reminded = 0
  const soon = new Date(nowMs + 2 * 86400000).toISOString().slice(0, 10), today = new Date(nowMs - 86400000).toISOString().slice(0, 10)
  const { data: ts } = await admin.from('tournaments').select('*').eq('status', 'draft').gte('date', today).lte('date', soon)
  for (const t of (ts ?? []) as any[]) {
    const hours = (startMsOf(t) - nowMs) / 3600000
    if (hours <= 0 || hours > 26) continue
    const { data: es } = await admin.from('tournament_entries').select('id, user_id').eq('tournament_id', t.id).eq('status', 'paid').is('reminded_at', null)
    for (const e of (es ?? []) as any[]) {
      const { data: claimed } = await admin.from('tournament_entries').update({ reminded_at: now }).eq('id', e.id).is('reminded_at', null).select('id')
      if (!claimed?.length) continue
      await tell(admin, [e.user_id], 'tournament_reminder', `${t.name} is tomorrow`, `Reminder: ${t.name} at ${getVenue(t.venue_slug).name}, ${formatDate(t.date)}${t.start_time ? ` at ${fmtClock(t.start_time)}` : ''}. Arrive 10 minutes early.`, `/tournaments/${t.id}`)
      reminded++
    }
  }
  return { lapsed: lapse.length, offered, reminded }
}
