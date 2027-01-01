// Server side of weekly regulars (see supabase/migrations/027_regulars.sql):
// setting a regular up, stopping one, and the two things the unpaid-booking cron
// does for held weeks -- remind, then release. The rules live in
// lib/regulars-rules.ts so the booking screen, this file and My bookings agree.
import { clockAt, fmtClock } from '@/lib/clock'
import type { SupabaseClient } from '@supabase/supabase-js'
import { VENUES } from '@/lib/venues'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { computeCourtPrice } from '@/lib/pricing'
import { loadPriceTests } from '@/lib/price-tests-server'
import { memberDiscount } from '@/lib/plan-rules'
import { loadPlanRows } from '@/lib/club-plans'
import { dayHours } from '@/lib/venue-hours'
import { loadVenueSettings, isOpenForBooking, weekFor } from '@/lib/venue-settings'
import { sendPushToUser } from '@/lib/push'
import { applyCancellationRefund } from '@/lib/cancellation'
import { notifyWaitlistForBookings } from '@/lib/waitlist'
import { formatDate } from '@/lib/utils'
import { reportMoneyIssue } from '@/lib/report'
import { friendShareCents } from '@/lib/share-rules'
import { currencyForRegion, formatPrice } from '@/lib/currency'
import { hhmm } from '@/lib/waitlist-rules'
import { withLink } from '@/lib/notify-links'
import { tell } from '@/lib/tell'
import {
  MAX_ACTIVE_REGULARS, MIN_SKIP_HOURS, RUN_WEEKS, addDays, canKeepGoing, extendedRun, lastRunStart, nextRunDates, payByFor, planWeeks, releaseDue, reminderDue, runOver, seriesDates, weekdayPlural,
  type DatedBusy, type PlannedWeek, type WeekReason,
} from '@/lib/regulars-rules'

type Admin = SupabaseClient<any>

export const tableMissing = (error: any): boolean =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205' || /(does not exist|schema cache)/i.test(String(error.message ?? '')))
// "That column isn't there": the database change hasn't been run.
export const columnMissing = (error: any): boolean =>
  !!error && (error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist|could not find .* column/i.test(String(error.message ?? '')))

export type RegularRules = { enabled: boolean; peakCap: number | null }
export type RegularRulesMap = Record<string, RegularRules>

// Club rules for regulars. No row means allowed with no limit, and so does a
// settings table that isn't there yet.
export async function loadRegularRules(db: any): Promise<RegularRulesMap> {
  const { data, error } = await db.from('regular_settings').select('venue_slug, enabled, peak_court_cap')
  if (error || !data) return {}
  const map: RegularRulesMap = {}
  for (const r of data as any[]) map[r.venue_slug] = { enabled: r.enabled !== false, peakCap: typeof r.peak_court_cap === 'number' ? r.peak_court_cap : null }
  return map
}

const numericName = (a: { name?: string }, b: { name?: string }) => String(a.name ?? '').localeCompare(String(b.name ?? ''), undefined, { numeric: true })

// The courts a run may use on each date, and what it would get.
type Court = { id: string; name?: string; type?: string | null; price_per_hour: number; price_per_hour_peak: number | null }
async function planAt(db: any, o: { slug: string; courtType: string | null; favourite: string | null; dates: string[]; startTime: string; durationMin: number; settings: any; peakCap: number | null; nowMs: number }): Promise<PlannedWeek<Court>[] | null> {
  const tz = timezoneForVenueSlug(o.slug)
  const { data: venueCourts } = await db.from('courts').select('id, name, type, price_per_hour, price_per_hour_peak, is_active').eq('venue_slug', o.slug).eq('is_active', true)
  const allCourts = ((venueCourts ?? []) as any[]).sort(numericName)
  const courts = allCourts.filter(c => (c.type ?? null) === o.courtType)
  const at = courts.findIndex(c => c.id === o.favourite)
  if (at > 0) courts.unshift(...courts.splice(at, 1))
  if (courts.length === 0) return null
  const { data: busyRows, error } = await db.from('bookings')
    .select('court_id, date, start_time, duration_minutes, status, regular_id')
    .in('court_id', allCourts.map(c => c.id)).in('date', o.dates).in('status', ['confirmed', 'blocked'])
  if (error) throw new Error(`Could not read taken courts: ${error.message}`)
  const busy: DatedBusy[] = ((busyRows ?? []) as any[]).map(b => ({ court_id: b.court_id, date: b.date, start_time: b.start_time, duration_minutes: b.duration_minutes, regular: !!b.regular_id && b.status === 'confirmed' }))
  const week = weekFor(o.settings, o.slug)
  return planWeeks<Court>({
    dates: o.dates, startTime: o.startTime, durationMin: o.durationMin, courts, busy, peakCap: o.peakCap,
    hoursFor: d => dayHours(week, d),
    startsInFuture: d => venueInstant(d, `${o.startTime}:00`, tz).getTime() > o.nowMs,
  })
}

async function discountFor(db: any, userId: string, slug: string): Promise<number> {
  const { data: profile } = await db.from('profiles').select('membership_tier, home_venue_slug').eq('id', userId).maybeSingle()
  const planRows = profile?.home_venue_slug ? await loadPlanRows(db, [profile.home_venue_slug]) : null
  return memberDiscount(planRows, { tier: profile?.membership_tier, homeSlug: profile?.home_venue_slug ?? null, bookingSlug: slug })
}

const endOf = (t: string, mins: number) => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + mins; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00` }
const weekPrice = (court: Court, date: string, startTime: string, durationMin: number, discount: number, tests: any): number =>
  parseFloat(computeCourtPrice(court as any, date, startTime, durationMin / 60, discount, tests).toFixed(2))

// Book the planned weeks into a series, each held until its pay-by, shared with the same friends.
async function bookWeeks(db: any, o: { userId: string; seriesId: string; slug: string; plan: PlannedWeek<Court>[]; skip: string[]; startTime: string; durationMin: number; discount: number; friends: string[] }) {
  const tz = timezoneForVenueSlug(o.slug), tests = await loadPriceTests(db, [o.slug])
  const booked: string[] = [], splitWeeks: string[] = [], clashes: { date: string; reason: WeekReason }[] = []
  for (const p of o.plan) {
    // Weeks the player chose to skip are simply not booked (and not "taken").
    if (o.skip.includes(p.date)) continue
    if (!p.court) { clashes.push({ date: p.date, reason: p.reason as WeekReason }); continue }
    const price = weekPrice(p.court, p.date, o.startTime, o.durationMin, o.discount, tests)
    const { data: inserted, error } = await db.from('bookings').insert({
      user_id: o.userId, court_id: p.court.id, date: p.date, start_time: `${o.startTime}:00`, end_time: endOf(o.startTime, o.durationMin),
      duration_minutes: o.durationMin, status: 'confirmed', payment_method: 'card', discount_applied: o.discount,
      price_nzd: price,
      regular_id: o.seriesId, pay_by: payByFor(p.date, o.startTime, tz).toISOString(),
    }).select('id').single()
    // Someone else got that court between our look and our insert: that week is taken.
    if (error) { clashes.push({ date: p.date, reason: 'taken' }); if (error.code !== '23P01' && error.code !== '23505') console.error('Could not book a regular week', p.date, error); continue }
    booked.push(p.date)
    if (o.friends.length > 0 && inserted?.id) {
      const share = friendShareCents(price, o.friends.length + 1) / 100
      const { error: splitError } = await db.from('booking_splits').insert(o.friends.map(f => ({
        booking_id: inserted.id, invited_by: o.userId, user_id: f, amount_nzd: share, status: 'pending',
      })))
      if (splitError) console.error('Could not split a regular week', p.date, splitError)
      else splitWeeks.push(p.date)
    }
  }
  return { booked, clashes, splitWeeks }
}

export type CreateResult =
  | { ok: true; regularId: string | null; booked: string[]; clashes: { date: string; reason: WeekReason }[] }
  | { ok: false; status: number; error: string }
const fail = (status: number, error: string): CreateResult => ({ ok: false, status, error })

// The first week is the booking the player has just made (they are on their way
// to pay for it). This books the rest of the series around it: each later week
// gets the lowest free court of the same type, or is skipped with a reason.
export async function createRegularWeeks(admin: Admin, input: { userId: string; firstBookingId: string; weeks: number; skipDates?: string[]; splitPlayerIds?: string[]; nowMs?: number }): Promise<CreateResult> {
  const nowMs = input.nowMs ?? Date.now()
  const db: any = admin
  if (input.weeks !== RUN_WEEKS) return fail(400, `Weekly games are ${RUN_WEEKS} at a time.`)

  const { data: first } = await db.from('bookings')
    .select('id, user_id, court_id, date, start_time, duration_minutes, status, regular_id, courts(id, venue_slug, type)')
    .eq('id', input.firstBookingId).maybeSingle()
  if (!first || first.user_id !== input.userId) return fail(404, 'We could not find that booking.')
  if (first.status !== 'confirmed') return fail(400, 'Only a confirmed booking can become a regular.')
  if (first.regular_id) return fail(400, 'That booking is already part of a regular.')
  const slug: string | undefined = first.courts?.venue_slug
  if (!slug || !VENUES.some(v => v.slug === slug)) return fail(400, 'We could not find that club.')
  const tz = timezoneForVenueSlug(slug)
  const startTime = hhmm(first.start_time)
  const durationMin: number = first.duration_minutes ?? 60
  if (venueInstant(first.date, `${startTime}:00`, tz).getTime() <= nowMs) return fail(400, 'That time has already started.')

  const settings = await loadVenueSettings(db)
  if (!isOpenForBooking(settings, slug)) return fail(400, "This club isn't taking bookings right now.")
  const rules = (await loadRegularRules(db))[slug]
  if (rules && !rules.enabled) return fail(403, 'This club has switched regulars off.')

  const { data: mine, error: mineError } = await db.from('regulars').select('id, venue_slug, start_date, start_time, weeks').eq('user_id', input.userId).eq('status', 'active')
  if (tableMissing(mineError) || columnMissing(mineError)) return fail(503, "Regulars aren't switched on yet.")
  if (mineError) return fail(500, 'Could not set up your regular. Please try again.')
  // A run that has finished no longer counts.
  if (((mine ?? []) as any[]).filter(m => !runOver(m, timezoneForVenueSlug(m.venue_slug), nowMs)).length >= MAX_ACTIVE_REGULARS) return fail(400, `You can have up to ${MAX_ACTIVE_REGULARS} regulars at once. Stop one first.`)

  const courtType: string | null = first.courts?.type ?? null
  // The later weeks try the first week's court first, so a regular who chose Court 2 keeps Court 2 whenever it is free.
  const plan = await planAt(db, { slug, courtType, favourite: first.court_id, dates: seriesDates(first.date, input.weeks).slice(1), startTime, durationMin, settings, peakCap: rules?.peakCap ?? null, nowMs })
  if (!plan) return fail(400, 'That club has no courts of that type.')
  if (plan.every(p => !p.court || (input.skipDates ?? []).includes(p.date))) {
    return { ok: true, regularId: null, booked: [], clashes: plan.map(p => ({ date: p.date, reason: p.reason as WeekReason })) }
  }

  const { data: series, error: seriesError } = await db.from('regulars').insert({
    user_id: input.userId, venue_slug: slug, court_type: courtType, start_time: `${startTime}:00`, duration_minutes: durationMin,
    start_date: first.date, weeks: input.weeks, clash_dates: [], status: 'active',
  }).select('id').single()
  if (tableMissing(seriesError) || columnMissing(seriesError)) return fail(503, "Regulars aren't switched on yet.")
  if (seriesError || !series) return fail(500, 'Could not set up your regular. Please try again.')

  const discount = await discountFor(db, input.userId, slug)

  // Friends who share every week (the "split every week" option): real, other players, at most three.
  const wantFriends = Array.from(new Set((input.splitPlayerIds ?? []).filter(id => typeof id === 'string' && id !== input.userId))).slice(0, 3)
  let friends: string[] = []
  if (wantFriends.length > 0) {
    const { data: found } = await db.from('profiles').select('id').in('id', wantFriends)
    friends = ((found ?? []) as any[]).map(f => f.id as string)
  }
  const { booked, clashes, splitWeeks } = await bookWeeks(db, { userId: input.userId, seriesId: series.id, slug, plan, skip: input.skipDates ?? [], startTime, durationMin, discount, friends })

  await db.from('bookings').update({ regular_id: series.id }).eq('id', first.id)
  if (clashes.length > 0) await db.from('regulars').update({ clash_dates: clashes.map(c => c.date) }).eq('id', series.id)

  if (booked.length === 0) {
    // Nothing but the first week came through: that isn't a regular.
    await db.from('bookings').update({ regular_id: null }).eq('id', first.id)
    await db.from('regulars').delete().eq('id', series.id)
    return { ok: true, regularId: null, booked: [], clashes }
  }

  if (friends.length > 0 && splitWeeks.length > 0) {
    try {
      const { data: me } = await db.from('profiles').select('full_name, nickname').eq('id', input.userId).maybeSingle()
      const myName = me?.nickname ?? me?.full_name ?? 'Someone'
      const { data: firstPrice } = await db.from('bookings').select('price_nzd').eq('id', first.id).maybeSingle()
      const share = friendShareCents(Number(firstPrice?.price_nzd) || 0, friends.length + 1) / 100
      const currency = currencyForRegion(VENUES.find(v => v.slug === slug)?.region)
      await db.from('notifications').insert(friends.map(f => ({
        user_id: f, type: 'split_request',
        message: `${myName} is splitting ${splitWeeks.length + 1} weekly games with you: about ${formatPrice(share, currency)} a week. Pay any week from My bookings.`,
      })))
    } catch { /* the splits are saved either way */ }
  }

  try {
    const message = `Your weekly games are set: ${weekdayPlural(first.date)} at ${fmtClock(startTime)}. ${booked.length + 1} of ${input.weeks} are booked. You pay for each at least 2 days before.`
    await db.from('notifications').insert({ user_id: input.userId, type: 'regular_created', message })
  } catch { /* the regular is saved either way */ }
  return { ok: true, regularId: series.id, booked, clashes }
}

// ------------------------------------------------------------- keep it going

export type KeepWeek = { date: string; price: number | null; reason: WeekReason | null }
export type KeepOffer = { weeks: KeepWeek[]; friends: string[] }
type Fail = { ok: false; status: number; error: string }
const no = (status: number, error: string): Fail => ({ ok: false, status, error })

// Everything needed to add four more games to a run: the run itself, what each date would get, and who shares it.
async function keepPlan(db: any, o: { userId: string; regularId: string; nowMs: number }) {
  const { data: series, error } = await db.from('regulars').select('id, user_id, venue_slug, court_type, start_time, duration_minutes, start_date, weeks, clash_dates, status').eq('id', o.regularId).maybeSingle()
  if (tableMissing(error)) return no(503, "Weekly games aren't switched on yet.")
  if (!series || series.user_id !== o.userId) return no(404, 'We could not find those weekly games.')
  if (series.status !== 'active') return no(400, 'Those weekly games were stopped.')
  const slug: string = series.venue_slug, tz = timezoneForVenueSlug(slug), startTime = hhmm(series.start_time), durationMin: number = series.duration_minutes
  if (runOver(series, tz, o.nowMs)) return no(400, 'Those weekly games have finished. Book a new one to start again.')
  if (!canKeepGoing(series, tz, o.nowMs)) return no(400, 'You can add 4 more the day after your first game.')
  const settings = await loadVenueSettings(db)
  if (!isOpenForBooking(settings, slug)) return no(400, "This club isn't taking bookings right now.")
  const rules = (await loadRegularRules(db))[slug]
  if (rules && !rules.enabled) return no(403, 'This club has switched weekly games off.')

  const { data: rows } = await db.from('bookings').select('id, court_id, date, status').eq('regular_id', series.id).neq('status', 'cancelled')
  const live = ((rows ?? []) as any[]).sort((a, b) => a.date.localeCompare(b.date))
  // The court they've had most, the newest first when it's even.
  const count: Record<string, number> = {}
  for (const b of live) count[b.court_id] = (count[b.court_id] ?? 0) + 1
  const favourite = [...live].reverse().map(b => b.court_id as string).sort((a, b) => count[b] - count[a])[0] ?? null
  const plan = await planAt(db, { slug, courtType: series.court_type ?? null, favourite, dates: nextRunDates(series), startTime, durationMin, settings, peakCap: rules?.peakCap ?? null, nowMs: o.nowMs })
  if (!plan) return no(400, 'That club has no courts of that type any more.')

  // Friends who share every week of the last four share the new ones too. The first game's friends alone may have been
  // for that game only, so the later weeks are what counts.
  const later = live.filter(b => b.date > lastRunStart(series))
  let friends: string[] = []
  if (later.length) {
    const { data: splits } = await db.from('booking_splits').select('booking_id, user_id, status').in('booking_id', later.map(b => b.id)).in('status', ['pending', 'paid'])
    const on: Record<string, Set<string>> = {}
    for (const x of (splits ?? []) as any[]) if (x.user_id && x.user_id !== o.userId) (on[x.user_id] ??= new Set()).add(x.booking_id)
    friends = Object.keys(on).filter(f => on[f].size === later.length).slice(0, 3)
  }
  return { ok: true as const, series, slug, tz, startTime, durationMin, plan, friends, played: live.length > 0 }
}

// What "Keep it going" would add, for the player to look at first.
export async function keepOffer(admin: Admin, input: { userId: string; regularId: string; nowMs?: number }): Promise<({ ok: true } & KeepOffer) | Fail> {
  const db: any = admin, k = await keepPlan(db, { ...input, nowMs: input.nowMs ?? Date.now() })
  if ('error' in k) return k
  const [discount, tests, names] = await Promise.all([
    discountFor(db, input.userId, k.slug), loadPriceTests(db, [k.slug]),
    k.friends.length ? db.from('profiles').select('id, nickname, full_name').in('id', k.friends) : Promise.resolve({ data: [] }),
  ])
  return {
    ok: true, friends: ((names.data ?? []) as any[]).map(f => f.nickname ?? String(f.full_name ?? 'A friend').split(' ')[0]),
    weeks: k.plan.map(p => ({ date: p.date, reason: p.reason, price: p.court ? weekPrice(p.court, p.date, k.startTime, k.durationMin, discount, tests) : null })),
  }
}

// Add the next four games to a run.
export async function keepGoing(admin: Admin, input: { userId: string; regularId: string; nowMs?: number }): Promise<{ ok: true; booked: string[]; clashes: { date: string; reason: WeekReason }[] } | Fail> {
  const db: any = admin, k = await keepPlan(db, { ...input, nowMs: input.nowMs ?? Date.now() })
  if ('error' in k) return k
  const { series } = k
  if (k.plan.every(p => !p.court)) return no(409, 'All 4 of those are already booked.')
  // Claim it first: only one of two taps moves the run on, so nothing is booked twice.
  const next = extendedRun(series), was = { start_date: series.start_date, weeks: series.weeks }
  const { data: claimed, error } = await db.from('regulars').update(next).eq('id', series.id).eq('status', 'active').eq('start_date', was.start_date).eq('weeks', was.weeks).select('id').maybeSingle()
  if (error) return no(500, 'Could not add those games. Please try again.')
  if (!claimed) return no(409, 'Those games have already been added.')

  const discount = await discountFor(db, input.userId, k.slug)
  const { booked, clashes, splitWeeks } = await bookWeeks(db, { userId: input.userId, seriesId: series.id, slug: k.slug, plan: k.plan, skip: [], startTime: k.startTime, durationMin: k.durationMin, discount, friends: k.friends })
  if (booked.length === 0) {
    await db.from('regulars').update(was).eq('id', series.id)
    return no(409, 'Someone just booked those times.')
  }
  if (clashes.length > 0) await db.from('regulars').update({ clash_dates: [...(series.clash_dates ?? []), ...clashes.map(c => c.date)] }).eq('id', series.id)
  if (splitWeeks.length > 0) {
    try {
      const { data: me } = await db.from('profiles').select('full_name, nickname').eq('id', input.userId).maybeSingle()
      await db.from('notifications').insert(k.friends.map(f => ({
        user_id: f, type: 'split_request',
        message: `${me?.nickname ?? me?.full_name ?? 'Someone'} added ${splitWeeks.length} more weekly ${splitWeeks.length === 1 ? 'game' : 'games'} with you: ${weekdayPlural(series.start_date)} at ${fmtClock(k.startTime)}. Pay any week from My bookings.`,
      })))
    } catch { /* the splits are saved either way */ }
  }
  return { ok: true, booked, clashes }
}

const dayMonth = (date: string) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(date + 'T12:00:00Z'))

// The day after the first of someone's last four games, the slot after their run opens to everyone: tell them once, while
// it's still free. Sent only that day or the next (a job that missed a day), and only once for each four.
export async function sendKeepGoing(admin: Admin, nowMs: number = Date.now()): Promise<number> {
  const db: any = admin
  const since = addDays(new Date(nowMs).toISOString().slice(0, 10), -(12 * 7 + 7))
  const { data, error } = await db.from('regulars').select('id, user_id, venue_slug, start_time, start_date, weeks').eq('status', 'active').gte('start_date', since)
  if (error || !data) return 0
  let sent = 0
  for (const r of data as any[]) {
    const tz = timezoneForVenueSlug(r.venue_slug)
    if (!canKeepGoing(r, tz, nowMs) || canKeepGoing(r, tz, nowMs - 2 * 24 * 3600 * 1000)) continue
    const type = withLink('regular_keep', `/mybookings?keep=${r.id}&from=${nextRunDates(r)[0]}`)
    try {
      const { data: told } = await db.from('notifications').select('id').eq('user_id', r.user_id).eq('type', type).limit(1)
      if (told?.length) continue
      const k = await keepPlan(db, { userId: r.user_id, regularId: r.id, nowMs })
      if ('error' in k) continue
      const free = k.plan.filter(p => p.court)
      if (!k.played || free.length === 0) continue
      const days = weekdayPlural(r.start_date), title = `Keep your ${days}?`
      const body = `${fmtClock(r.start_time)} on ${dayMonth(free[0].date)} is open to everyone from today. Tap to add ${free.length === 1 ? '1 more game' : `${free.length} more games`}.`
      const { error: saveError } = await db.from('notifications').insert({ user_id: r.user_id, type, message: `${title} ${body}` })
      if (saveError) continue
      await sendPushToUser(admin as any, r.user_id, { title, body, url: `/mybookings?keep=${r.id}` })
      sent++
    } catch (err) { console.error('Could not send a keep-it-going alert', r.id, err) }
  }
  return sent
}

// Stop a regular: unpaid weeks still to come are let go (and anyone waiting for
// them is told); weeks already paid are kept and played.
export async function stopRegular(admin: Admin, input: { userId: string; regularId: string; nowMs?: number }): Promise<{ ok: true; released: number; keptPaid: number; refunded?: number } | { ok: false; status: number; error: string }> {
  const nowMs = input.nowMs ?? Date.now()
  const db: any = admin
  const { data: series, error } = await db.from('regulars').select('id, user_id, venue_slug, status').eq('id', input.regularId).maybeSingle()
  if (tableMissing(error)) return { ok: false, status: 503, error: "Regulars aren't switched on yet." }
  if (!series || series.user_id !== input.userId) return { ok: false, status: 404, error: 'We could not find that regular.' }
  if (series.status === 'stopped') return { ok: true, released: 0, keptPaid: 0, refunded: 0 }

  await db.from('regulars').update({ status: 'stopped', stopped_at: new Date(nowMs).toISOString() }).eq('id', series.id)
  const tz = timezoneForVenueSlug(series.venue_slug)
  const { data: weeks } = await db.from('bookings')
    .select('id, user_id, court_id, date, start_time, price_nzd, stripe_payment_id, payment_method, status')
    .eq('regular_id', series.id).eq('status', 'confirmed')
  const future = ((weeks ?? []) as any[]).filter(b => venueInstant(b.date, `${hhmm(b.start_time)}:00`, tz).getTime() > nowMs)
  // A week paid from the Padel Wallet is paid for, though it has no card payment on it.
  const unpaid = future.filter(b => !b.stripe_payment_id && b.payment_method === 'card')
  const ids: string[] = []
  for (const b of unpaid) {
    const { data: cancelled } = await db.from('bookings').update({ status: 'cancelled' }).eq('id', b.id).eq('status', 'confirmed').select('id').maybeSingle()
    if (!cancelled) continue
    ids.push(b.id)
    try { await applyCancellationRefund(admin as any, b, { byStaff: true }) } catch (err) {
      reportMoneyIssue('Could not unwind a stopped regular week', { bookingId: b.id, error: err instanceof Error ? err.message : String(err) })
    }
  }
  // Weeks paid for in advance (as one payment covering several) are given back, each its
  // own slice, as long as they are still a day or more away. Weeks played within the
  // next day are kept, like any other paid week.
  const paidFuture = future.filter(b => b.stripe_payment_id)
  let refunded = 0
  if (paidFuture.length > 0) {
    const { data: slices, error: sliceError } = await db.from('bookings').select('id, paid_cents').in('id', paidFuture.map(b => b.id))
    const prepaid = new Set(!sliceError ? ((slices ?? []) as any[]).filter(r => r.paid_cents).map(r => r.id as string) : [])
    for (const b of paidFuture) {
      if (!prepaid.has(b.id)) continue
      if (venueInstant(b.date, `${hhmm(b.start_time)}:00`, tz).getTime() - nowMs < MIN_SKIP_HOURS * 3600 * 1000) continue
      const { data: cancelled } = await db.from('bookings').update({ status: 'cancelled' }).eq('id', b.id).eq('status', 'confirmed').select('id').maybeSingle()
      if (!cancelled) continue
      ids.push(b.id)
      refunded++
      try { await applyCancellationRefund(admin as any, b) } catch (err) {
        reportMoneyIssue('Could not refund a prepaid week of a stopped regular', { bookingId: b.id, error: err instanceof Error ? err.message : String(err) })
      }
    }
  }
  await notifyWaitlistForBookings(admin, ids)
  return { ok: true, released: ids.length - refunded, keptPaid: future.length - unpaid.length - refunded, refunded }
}

const fmtPayBy = (iso: string, tz: string): string =>
  `${new Intl.DateTimeFormat('en-NZ', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))}, ${clockAt(iso, tz)}`

// Held weeks nobody paid for by their deadline go back on sale. Returns how many.
export async function releaseOverdueRegularWeeks(admin: Admin, nowMs: number = Date.now()): Promise<number> {
  const db: any = admin
  const { data, error } = await db.from('bookings')
    .select('id, user_id, court_id, date, start_time, price_nzd, stripe_payment_id, payment_method, pay_by, courts(venue_slug)')
    .eq('status', 'confirmed').eq('payment_method', 'card').is('stripe_payment_id', null)
  if (error || !data) return 0
  const due = (data as any[]).filter(b => b.pay_by && releaseDue(b.pay_by, nowMs))
  const released: string[] = []
  for (const b of due) {
    const { data: cancelled } = await db.from('bookings').update({ status: 'cancelled' }).eq('id', b.id).eq('status', 'confirmed').select('id').maybeSingle()
    if (!cancelled) continue
    released.push(b.id)
    try { await applyCancellationRefund(admin as any, b, { byStaff: true }) } catch (err) {
      reportMoneyIssue('Could not unwind a released regular week', { bookingId: b.id, error: err instanceof Error ? err.message : String(err) })
    }
    try {
      const tz = timezoneForVenueSlug(b.courts?.venue_slug)
      await tell(db, b.user_id, { type: 'booking_released', url: '/mybookings', title: 'Court released', body: `Your ${formatDate(b.date)}, ${fmtClock(b.start_time)} court was released because it wasn't paid by ${fmtPayBy(b.pay_by, tz)}. Your other weekly games carry on.` })
    } catch { /* best effort */ }
  }
  if (released.length > 0) {
    await db.from('open_matches').update({ status: 'cancelled' }).in('booking_id', released).eq('status', 'open')
    await notifyWaitlistForBookings(admin, released)
  }
  return released.length
}

// One reminder per held week, once it is within a week of play and unpaid.
export async function sendRegularReminders(admin: Admin, nowMs: number = Date.now()): Promise<number> {
  const db: any = admin
  const { data, error } = await db.from('bookings')
    .select('id, user_id, date, start_time, pay_by, pay_reminded_at, courts(venue_slug)')
    .eq('status', 'confirmed').eq('payment_method', 'card').is('stripe_payment_id', null)
  if (error || !data) return 0
  let sent = 0
  for (const b of data as any[]) {
    if (!b.pay_by || b.pay_reminded_at) continue
    const tz = timezoneForVenueSlug(b.courts?.venue_slug)
    if (!reminderDue(venueInstant(b.date, `${hhmm(b.start_time)}:00`, tz).getTime(), nowMs, b.pay_reminded_at)) continue
    // Claim it first so two overlapping cron runs can't both send it.
    const { data: claimed } = await db.from('bookings').update({ pay_reminded_at: new Date(nowMs).toISOString() }).eq('id', b.id).is('pay_reminded_at', null).select('id').maybeSingle()
    if (!claimed) continue
    const message = `Your weekly game on ${formatDate(b.date)} at ${fmtClock(b.start_time)} needs paying by ${fmtPayBy(b.pay_by, tz)}. Tap to pay.`
    try {
      await db.from('notifications').insert({ user_id: b.user_id, type: withLink('regular_payment', `/mybookings?open=${b.id}`), message })
      await sendPushToUser(admin as any, b.user_id, { title: 'Pay for your weekly game', body: message, url: `/mybookings?open=${b.id}` })
      sent++
    } catch { /* best effort */ }
  }
  return sent
}

// Whether paying a regular's weeks in advance is switched on: it needs the column that
// remembers each week's slice of a shared payment (036_regular_prepay.sql).
export async function prepayReady(admin: Admin): Promise<boolean> {
  const { error } = await (admin as any).from('bookings').select('paid_cents').limit(1)
  return !error
}
