// Server-only: racket and ball hire. Rules live in lib/hire-rules.ts; this file reads and writes the database and Stripe.
import { stripe } from '@/lib/stripe'
import { accountForIntent, createCheckout, paymentTarget } from '@/lib/club-payments'
import { tableMissing } from '@/lib/club-server'
import { reportMoneyIssue } from '@/lib/report'
import { REFUND_APPLICATION_FEE } from '@/lib/connect-rules'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { fmtClock } from '@/lib/clock'
import { toMinutes } from '@/lib/venue-hours'
import { formatDate } from '@/lib/utils'
import { withLink } from '@/lib/notify-links'
import { addOrders, canAddHire, checkOrder, deskState, gearLine, hireOffered, racketsLeft, rentsBalls, rentsRackets, settingsFromRow, type DeskState, type HireOrder, type HireSettings, type HireView } from '@/lib/hire-rules'

export const hireMissing = tableMissing
// An unpaid hire holds its rackets this long while the player is on Stripe's page (the same 20 minutes a court is held).
const HOLD_MS = 20 * 60_000

// The club's hire settings. Null when database change 078 hasn't been run (nothing about hire shows).
export async function loadHireSettings(admin: any, slug: string): Promise<HireSettings | null> {
  const { data, error } = await admin.from('club_hire').select('*').eq('venue_slug', slug).maybeSingle()
  if (hireMissing(error)) return null
  return settingsFromRow(data)
}
export async function loadHireSettingsMap(admin: any, slugs: string[]): Promise<Record<string, HireSettings> | null> {
  if (!slugs.length) return {}
  const { data, error } = await admin.from('club_hire').select('*').in('venue_slug', slugs)
  if (hireMissing(error)) return null
  return Object.fromEntries(((data ?? []) as any[]).map(r => [r.venue_slug, settingsFromRow(r)]))
}

export async function saveHireSettings(admin: any, slug: string, s: HireSettings): Promise<{ ok: true } | { ok: false; missing?: boolean }> {
  const { error } = await admin.from('club_hire').upsert({ venue_slug: slug, enabled: s.enabled, racket_price: s.racketPrice, racket_stock: s.racketStock, balls_price: s.ballsPrice, updated_at: new Date().toISOString() })
  if (hireMissing(error)) return { ok: false, missing: true }
  return error ? { ok: false } : { ok: true }
}

type GameRow = { id: string; user_id: string | null; date: string; start_time: string; end_time: string; status: string; court_id: string; courts?: { name?: string; venue_slug?: string } | null }
const startMs = (b: GameRow) => venueInstant(b.date, String(b.start_time).slice(0, 5) + ':00', timezoneForVenueSlug(b.courts?.venue_slug)).getTime()
const live = (h: any, nowMs: number) => h.status === 'paid' || (h.status === 'pending' && nowMs - Date.parse(h.created_at) < HOLD_MS)

async function loadGame(admin: any, bookingId: string): Promise<GameRow | null> {
  const { data } = await admin.from('bookings').select('id, user_id, date, start_time, end_time, status, court_id, courts(name, venue_slug)').eq('id', bookingId).maybeSingle()
  return data ?? null
}
// The booker, or a player with a share in the game.
async function inGame(admin: any, game: GameRow, userId: string): Promise<boolean> {
  if (game.user_id === userId) return true
  const { data } = await admin.from('booking_splits').select('id').eq('booking_id', game.id).eq('user_id', userId).in('status', ['pending', 'paid']).limit(1)
  return !!data?.length
}

// Rackets already taken at the time of this game: hires on games at the same club that overlap it.
async function racketsTakenAt(admin: any, game: GameRow, nowMs: number): Promise<number> {
  const slug = game.courts?.venue_slug
  const { data } = await admin.from('booking_hires').select('rackets, status, created_at, bookings!inner(date, start_time, end_time, status)')
    .eq('venue_slug', slug).gt('rackets', 0).in('status', ['paid', 'pending']).eq('bookings.date', game.date)
  return ((data ?? []) as any[])
    .filter(h => live(h, nowMs) && h.bookings?.status !== 'cancelled' && String(h.bookings.start_time) < String(game.end_time) && String(h.bookings.end_time) > String(game.start_time))
    .reduce((t, h) => t + Number(h.rackets), 0)
}

// A booking that moves keeps the rackets paid for with it, so a new time needs that many free. Null when it has none (or
// hire isn't on); otherwise whether a start time that day has enough.
export async function racketsForMove(admin: any, bookingId: string, slug: string, date: string, nowMs: number): Promise<{ rackets: number; fits: (startMin: number, minutes: number) => boolean } | null> {
  const { data: own, error } = await admin.from('booking_hires').select('rackets, status, created_at').eq('booking_id', bookingId).gt('rackets', 0).in('status', ['paid', 'pending'])
  const rackets = ((error ? [] : own ?? []) as any[]).filter(h => live(h, nowMs)).reduce((t, h) => t + Number(h.rackets), 0)
  if (rackets === 0) return null
  const s = await loadHireSettings(admin, slug)
  if (!s) return null
  const { data } = await admin.from('booking_hires').select('rackets, status, created_at, bookings!inner(date, start_time, end_time, status)')
    .eq('venue_slug', slug).gt('rackets', 0).in('status', ['paid', 'pending']).neq('booking_id', bookingId).eq('bookings.date', date)
  const others = ((data ?? []) as any[]).filter(h => live(h, nowMs) && h.bookings?.status !== 'cancelled')
    .map(h => ({ from: toMinutes(h.bookings.start_time), to: toMinutes(h.bookings.end_time) || 1440, n: Number(h.rackets) }))
  return { rackets, fits: (start, minutes) => racketsLeft(s.racketStock, others.filter(o => o.from < start + minutes && o.to > start).reduce((t, o) => t + o.n, 0)) >= rackets }
}

export async function hireViews(admin: any, games: GameRow[], userId: string, nowMs: number): Promise<Record<string, HireView> | null> {
  const slugs = Array.from(new Set(games.map(g => g.courts?.venue_slug).filter(Boolean))) as string[]
  const settings = await loadHireSettingsMap(admin, slugs)
  if (!settings) return null
  const ids = games.map(g => g.id)
  const { data: mine } = ids.length ? await admin.from('booking_hires').select('booking_id, rackets, balls').in('booking_id', ids).eq('user_id', userId).eq('status', 'paid') : { data: [] }
  const out: Record<string, HireView> = {}
  for (const g of games) {
    const slug = g.courts?.venue_slug ?? ''
    const s = settings[slug]
    const got = addOrders(((mine ?? []) as any[]).filter(h => h.booking_id === g.id).map(h => ({ rackets: Number(h.rackets), balls: Number(h.balls) })))
    let offer: HireView['offer'] = null
    if (s && hireOffered(s) && g.status === 'confirmed' && canAddHire(startMs(g), nowMs)) {
      const left = rentsRackets(s) ? racketsLeft(s.racketStock, await racketsTakenAt(admin, g, nowMs)) : 0
      offer = { racketPrice: rentsRackets(s) ? s.racketPrice : null, ballsPrice: rentsBalls(s) ? s.ballsPrice : null, racketsLeft: left, currency: currencyForVenueSlug(slug) }
      if (offer.racketsLeft === 0 && offer.ballsPrice == null) offer = null
    }
    if (offer || got.rackets + got.balls > 0) out[g.id] = { offer, got }
  }
  return out
}

// Add gear to a game: checks it, records it as pending, and opens Stripe's page. The webhook marks it paid.
export async function startHire(admin: any, input: { bookingId: string; userId: string; rackets: unknown; balls: unknown; origin: string; nowMs: number }):
  Promise<{ url: string } | { error: string; status: number }> {
  const game = await loadGame(admin, input.bookingId)
  if (!game || game.status !== 'confirmed') return { error: 'That game isn’t on any more.', status: 400 }
  if (!(await inGame(admin, game, input.userId))) return { error: 'You’re not in that game.', status: 403 }
  const slug = game.courts?.venue_slug ?? ''
  const s = await loadHireSettings(admin, slug)
  if (!s) return { error: 'Hire isn’t switched on yet.', status: 503 }
  if (!canAddHire(startMs(game), input.nowMs)) return { error: 'Gear can be added up to an hour before the game. Ask at the desk.', status: 400 }
  // An earlier try they never paid for lets go of its rackets first, or they'd be blocked by their own hold.
  await admin.from('booking_hires').update({ status: 'cancelled' }).eq('booking_id', game.id).eq('user_id', input.userId).eq('status', 'pending')
  const left = racketsLeft(s.racketStock, await racketsTakenAt(admin, game, input.nowMs))
  const check = checkOrder(s, { rackets: input.rackets, balls: input.balls }, left)
  if ('error' in check) return { error: check.error, status: 400 }
  const currency = currencyForVenueSlug(slug)
  // Put aside, then counted again: two players taking the last rackets at the same moment both looked before either had
  // them. Whoever finds too many promised lets theirs go and tries again a moment later, so never more than there are.
  let hire: { id: string } | null = null
  for (let go = 0; go < 5 && !hire; go++) {
    const { data, error } = await admin.from('booking_hires').insert({ booking_id: game.id, user_id: input.userId, venue_slug: slug, rackets: check.order.rackets, balls: check.order.balls, amount: check.amount, currency }).select('id').single()
    if (error || !data) return { error: hireMissing(error) ? 'Hire isn’t switched on yet.' : 'Could not add that. Please try again.', status: hireMissing(error) ? 503 : 500 }
    if (check.order.rackets === 0 || await racketsTakenAt(admin, game, Date.now()) <= s.racketStock) { hire = data; break }
    await admin.from('booking_hires').update({ status: 'cancelled' }).eq('id', data.id)
    await new Promise(r => setTimeout(r, 60 + Math.random() * 240 * (go + 1)))
    if (racketsLeft(s.racketStock, await racketsTakenAt(admin, game, Date.now())) < check.order.rackets) break
  }
  if (!hire) return { error: 'Someone just took the last rackets for that time. Try fewer, or ask at the desk.', status: 409 }
  const cents = Math.round(check.amount * 100)
  const line = (name: string, unit: number, qty: number) => ({ price_data: { currency, product_data: { name, description: `${game.courts?.name ?? 'Court'} · ${formatDate(game.date)} · ${fmtClock(game.start_time)} · pick up at the desk` }, unit_amount: Math.round(unit * 100) }, quantity: qty })
  try {
    const target = await paymentTarget(admin, slug, cents)
    const session = await createCheckout({
      payment_method_types: ['card'],
      mode: 'payment',
      line_items: [
        ...(check.order.rackets > 0 ? [line('Racket hire', s.racketPrice!, check.order.rackets)] : []),
        ...(check.order.balls > 0 ? [line('Tube of balls', s.ballsPrice!, check.order.balls)] : []),
      ],
      success_url: `${input.origin}/mybookings?open=${game.id}&hire=paid`,
      cancel_url: `${input.origin}/mybookings?open=${game.id}`,
      metadata: { type: 'hire', hireId: hire.id, bookingId: game.id, userId: input.userId },
    }, target)
    await admin.from('booking_hires').update({ stripe_session_id: session.id }).eq('id', hire.id)
    return { url: session.url! }
  } catch (err) {
    await admin.from('booking_hires').update({ status: 'cancelled' }).eq('id', hire.id)
    console.error('Could not open hire checkout', err)
    return { error: 'Could not open the payment page. Please try again.', status: 500 }
  }
}

async function refundHire(paymentIntent: string, hireId: string): Promise<boolean> {
  try {
    const account = await accountForIntent(paymentIntent)
    if (account) await stripe.refunds.create({ payment_intent: paymentIntent, refund_application_fee: REFUND_APPLICATION_FEE }, { stripeAccount: account })
    else await stripe.refunds.create({ payment_intent: paymentIntent })
    return true
  } catch (err: any) {
    if (err?.code === 'charge_already_refunded') return true
    reportMoneyIssue('Gear hire refund failed', { hireId, paymentIntent, stripeCode: err?.code, stripeMessage: err?.message })
    return false
  }
}

// Stripe says a hire was paid. First delivery only. A game cancelled while they were paying: straight back.
export async function markHirePaid(admin: any, hireId: string, paymentIntent: string | null): Promise<void> {
  const problem = await lateHire(admin, hireId, Date.now())
  const { data: h } = await admin.from('booking_hires').update({ status: 'paid', stripe_payment_id: paymentIntent, paid_at: new Date().toISOString() })
    .eq('id', hireId).in('status', ['pending', 'cancelled']).is('stripe_payment_id', null).select('id, booking_id, user_id, amount, currency, bookings(status)').maybeSingle()
  if (!h) return
  const why = h.bookings?.status === 'cancelled' ? 'That game was cancelled before your gear hire went through' : problem
  if (why && paymentIntent) {
    const back = await refundHire(paymentIntent, h.id), money = formatPrice(Number(h.amount), h.currency)
    // Never left as paid: the desk would hand out gear that isn't theirs (or isn't there).
    await admin.from('booking_hires').update({ status: back ? 'refunded' : 'cancelled' }).eq('id', h.id)
    await admin.from('notifications').insert({ user_id: h.user_id, type: withLink(h.bookings?.status === 'cancelled' ? 'booking_cancelled' : 'refund', `/mybookings?open=${h.booking_id}`),
      message: back ? `${why}, so your ${money} is being refunded to your card.` : `${why}. We're refunding your ${money} and will be in touch.` })
  }
}

// Paid on a page whose hold had run out, or that they had left for another one: is the gear still theirs to have?
async function lateHire(admin: any, hireId: string, nowMs: number): Promise<string | null> {
  const { data: h } = await admin.from('booking_hires').select('id, booking_id, user_id, venue_slug, rackets, status, created_at, stripe_payment_id').eq('id', hireId).maybeSingle()
  if (!h || h.stripe_payment_id || live(h, nowMs)) return null
  // They started again on a second page and paid on that one as well.
  const { data: other } = await admin.from('booking_hires').select('id').eq('booking_id', h.booking_id).eq('user_id', h.user_id).eq('status', 'paid').gt('paid_at', h.created_at).limit(1)
  if (other?.length) return 'You had already paid for your gear for this game'
  if (!h.rackets) return null
  // Their own other page, not paid for, doesn't count against them.
  await admin.from('booking_hires').update({ status: 'cancelled' }).eq('booking_id', h.booking_id).eq('user_id', h.user_id).eq('status', 'pending').neq('id', h.id)
  const game = await loadGame(admin, h.booking_id), s = await loadHireSettings(admin, h.venue_slug)
  if (!game || !s) return null
  return racketsLeft(s.racketStock, await racketsTakenAt(admin, game, nowMs)) < Number(h.rackets) ? 'The last hire rackets were taken before your payment went through' : null
}

// A game is cancelled: every paid hire on it is refunded in full (the gear wasn't used). Returns how many.
export async function refundHiresFor(admin: any, bookingId: string): Promise<number> {
  const { data, error } = await admin.from('booking_hires').select('id, user_id, amount, currency, stripe_payment_id').eq('booking_id', bookingId).eq('status', 'paid')
  if (error || !data?.length) {
    // Unpaid ones can't be paid against a cancelled game any more.
    if (!error) await admin.from('booking_hires').update({ status: 'cancelled' }).eq('booking_id', bookingId).eq('status', 'pending')
    return 0
  }
  let n = 0
  for (const h of data as any[]) {
    const back = h.stripe_payment_id ? await refundHire(h.stripe_payment_id, h.id) : false
    if (!back) continue
    await admin.from('booking_hires').update({ status: 'refunded' }).eq('id', h.id)
    await admin.from('notifications').insert({ user_id: h.user_id, type: withLink('booking_cancelled', '/mybookings'),
      message: `Your gear hire for that game (${formatPrice(Number(h.amount), h.currency)}) is being refunded to your card too.` })
    n++
  }
  await admin.from('booking_hires').update({ status: 'cancelled' }).eq('booking_id', bookingId).eq('status', 'pending')
  return n
}

// The front desk: today's paid hires at a club, in game order.
export type DeskHire = { id: string; time: string; court: string; who: string; rackets: number; balls: number; gear: string; state: DeskState }
export async function deskHires(admin: any, slug: string, date: string): Promise<DeskHire[] | null> {
  const { data: rows, error } = await admin.from('booking_hires').select('id, rackets, balls, handed_out_at, returned_at, user_id, bookings!inner(date, start_time, status, courts(name))')
    .eq('venue_slug', slug).eq('status', 'paid').eq('bookings.date', date)
  if (hireMissing(error)) return null
  if (error) { console.error('Could not load today\'s hire', error); return [] }
  // Names from profiles (booking_hires points at the login, not the profile, so they can't be joined in one read).
  const ids = Array.from(new Set(((rows ?? []) as any[]).map(r => r.user_id)))
  const { data: ps } = ids.length ? await admin.from('profiles').select('id, full_name, nickname').in('id', ids) : { data: [] }
  const name = new Map(((ps ?? []) as any[]).map(p => [p.id, p]))
  return shape(((rows ?? []) as any[]).map(r => ({ ...r, profiles: name.get(r.user_id) })))
}
function shape(rows: any[]): DeskHire[] {
  return rows.filter(r => r.bookings?.status !== 'cancelled')
    .map(r => {
      const p = r.profiles ?? {}
      const who = String(p.nickname ?? p.full_name ?? 'Player').trim()
      return { id: r.id, time: String(r.bookings.start_time).slice(0, 5), court: r.bookings.courts?.name ?? 'Court', who,
        rackets: Number(r.rackets), balls: Number(r.balls), gear: gearLine({ rackets: Number(r.rackets), balls: Number(r.balls) }), state: deskState(r) }
    })
    .sort((a, b) => a.time.localeCompare(b.time) || a.court.localeCompare(b.court))
}

export async function deskAction(admin: any, slug: string, hireId: string, action: 'out' | 'back' | 'undo'): Promise<boolean> {
  const now = new Date().toISOString()
  const patch = action === 'out' ? { handed_out_at: now } : action === 'back' ? { returned_at: now } : { handed_out_at: null, returned_at: null }
  const { data } = await admin.from('booking_hires').update(patch).eq('id', hireId).eq('venue_slug', slug).eq('status', 'paid').select('id').maybeSingle()
  return !!data
}

// Your money: gear hire paid for games in a date range at a club.
export async function hireTakings(admin: any, slug: string, from: string, to: string): Promise<{ amount: number; count: number } | null> {
  const { data, error } = await admin.from('booking_hires').select('amount, bookings!inner(date)').eq('venue_slug', slug).eq('status', 'paid').gte('bookings.date', from).lte('bookings.date', to)
  if (hireMissing(error)) return null
  const rows = (data ?? []) as any[]
  return { amount: Math.round(rows.reduce((t, r) => t + Number(r.amount), 0) * 100) / 100, count: rows.length }
}
