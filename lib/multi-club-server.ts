// Server-only: one login, several clubs (072_several_clubs.sql). club_access lists every club a team member may run;
// the club they are looking at stays in profiles.managed_venue_slug, so every existing "only your club" rule (database
// policies and server checks alike) keeps working. Switching clubs changes that one column, and only to a listed club.
// Without the 072 change everything here quietly reports "not switched on" and the app behaves as before.
import { getVenue, VENUES } from '@/lib/venues'
import { countryOfVenue, covers, scopeOf, type Reach } from '@/lib/team'
import { currencyForVenueSlug } from '@/lib/currency'
import { venueClock } from '@/lib/today'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { dayHours } from '@/lib/venue-hours'
import { addDays, computeMoneyTab, type TabBooking } from '@/lib/money-tab'
import { canSwitch, copyCourts, nextManagerClubs, type ClubRow, type Ranked } from '@/lib/multi-club'

type Fail = { ok: false; status: number; error: string }
const fail = (status: number, error: string): Fail => ({ ok: false, status, error })
const NOT_ON = fail(503, "Several clubs isn't switched on yet. Run the 072 database change first.")
const missing = (e: any) => !!e && (e.code === '42P01' || e.code === '42703' || e.code === 'PGRST205' || /club_access|requested_by|copy_from|does not exist|schema cache/i.test(e.message ?? ''))
const nameOf = (slug: string) => getVenue(slug)?.name ?? slug

// Every club this person can run, or null when 072 hasn't been run.
export async function accessOf(admin: any, userId: string): Promise<string[] | null> {
  const { data, error } = await admin.from('club_access').select('venue_slug').eq('user_id', userId)
  if (error) return null
  return ((data ?? []) as any[]).map(r => r.venue_slug as string).filter(s => VENUES.some(v => v.slug === s))
}

// The people (ids) who can run this club through club_access. Empty on any error.
export async function accessHolders(admin: any, venueSlug: string): Promise<Set<string>> {
  try {
    const { data, error } = await admin.from('club_access').select('user_id').eq('venue_slug', venueSlug)
    return error ? new Set() : new Set(((data ?? []) as any[]).map(r => r.user_id as string))
  } catch { return new Set() }
}

export async function addAccess(admin: any, userId: string, venueSlug: string | null | undefined): Promise<void> {
  if (!venueSlug) return
  try { await admin.from('club_access').upsert({ user_id: userId, venue_slug: venueSlug }, { onConflict: 'user_id,venue_slug', ignoreDuplicates: true }) } catch { /* 072 not run */ }
}
export async function removeAllAccess(admin: any, userId: string): Promise<void> {
  try { await admin.from('club_access').delete().eq('user_id', userId) } catch { /* 072 not run */ }
}

// A team member's clubs as this person sees them: `here` are the ones they may act on, `elsewhere` the ones that belong to
// someone else. A member can be looking at another club right now, so their list counts as well as the club on screen.
// Null for people who cover a country or every club: the ordinary reach rules are enough for them.
export async function clubsHereAndElsewhere(admin: any, caller: { id: string; role: string; reach: Reach }, row: { id: string; role: string; managed_venue_slug?: string | null; managed_country?: string | null }): Promise<{ here: string[]; elsewhere: string[] } | null> {
  if ((row.role !== 'admin' && row.role !== 'staff') || scopeOf(row).kind !== 'club') return null
  const theirs = Array.from(new Set([row.managed_venue_slug as string, ...((await accessOf(admin, row.id)) ?? [])]))
  // An investor acts for all their clubs; a manager only for the one they are at.
  const mine = new Set([...(caller.reach.venueSlug ? [caller.reach.venueSlug] : []), ...(caller.role === 'admin' && caller.reach.venueSlug ? (await accessOf(admin, caller.id)) ?? [] : [])])
  const isMine = (s: string) => mine.has(s) || covers(caller.reach, { kind: 'club', venueSlug: s })
  return { here: theirs.filter(isMine), elsewhere: theirs.filter(s => !isMine(s)) }
}

export type SwitcherView = { clubs: ClubRow[]; current: string | null; pending: { id: string; name: string }[]; investor: boolean }

// What the club switcher row shows. Null = nothing to show (not a club team member, a platform or country account,
// or 072 not run).
export async function switcherView(admin: any, me: { id: string; role: string; managedVenue: string | null }): Promise<SwitcherView | null> {
  if (me.role !== 'admin' && me.role !== 'staff') return null
  if (!me.managedVenue) return null
  const access = await accessOf(admin, me.id)
  if (!access) return null
  const list = Array.from(new Set([me.managedVenue, ...access]))
  const clubs = list.map(slug => ({ slug, name: nameOf(slug) }))
  let pending: { id: string; name: string }[] = []
  if (me.role === 'admin') {
    const { data } = await admin.from('club_requests').select('id, club_name').eq('requested_by', me.id).eq('status', 'pending')
    pending = ((data ?? []) as any[]).map(r => ({ id: r.id, name: r.club_name }))
  }
  return { clubs, current: me.managedVenue, pending, investor: me.role === 'admin' }
}

export async function switchClub(admin: any, me: { id: string; role: string }, slug: unknown): Promise<{ ok: true } | Fail> {
  const access = await accessOf(admin, me.id)
  if (!access) return NOT_ON
  if (!canSwitch(me.role, access, slug)) return fail(403, "You don't run that club.")
  const { error } = await admin.from('profiles').update({ managed_venue_slug: slug, managed_country: null }).eq('id', me.id)
  return error ? fail(500, 'Could not switch clubs. Try again.') : { ok: true }
}

// ---- Add another club (B2) ----
const clean = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

export async function requestClub(admin: any, me: { id: string; role: string; email: string | null; name: string | null; managedVenue: string | null }, raw: any): Promise<{ ok: true; id: string } | Fail> {
  if (me.role !== 'admin' || !me.managedVenue) return fail(403, 'Only an investor can add a club.')
  const access = await accessOf(admin, me.id)
  if (!access) return NOT_ON
  const clubName = clean(raw?.clubName, 80), address = clean(raw?.address, 140), city = clean(raw?.city, 60)
  const courts = Number(raw?.courts)
  if (clubName.length < 2) return fail(400, 'Enter the club name.')
  if (address.length < 4) return fail(400, 'Enter the street address.')
  if (city.length < 2) return fail(400, 'Enter the town or city.')
  if (!Number.isInteger(courts) || courts < 1 || courts > 30) return fail(400, 'Enter how many courts, from 1 to 30.')
  const copyFrom = raw?.copyFrom ? String(raw.copyFrom) : null
  if (copyFrom && !access.includes(copyFrom) && copyFrom !== me.managedVenue) return fail(400, "You can only copy a club you run.")
  const { data: dup } = await admin.from('club_requests').select('id').eq('requested_by', me.id).eq('status', 'pending').ilike('club_name', clubName).limit(1)
  if ((dup ?? []).length) return fail(409, 'That club is already waiting for approval.')
  const { data, error } = await admin.from('club_requests').insert({
    club_name: clubName, address, city, courts, country: countryOfVenue(me.managedVenue) ?? 'New Zealand',
    contact_name: me.name || 'Investor', email: me.email ?? '', status: 'pending', requested_by: me.id, copy_from: copyFrom,
  }).select('id').single()
  if (error || !data) return missing(error) ? NOT_ON : fail(500, 'Could not send that. Try again.')
  // PadelTech's platform admins hear about it in the bell, like a first club.
  const { data: staff } = await admin.from('profiles').select('id').eq('role', 'admin').is('managed_venue_slug', null).is('managed_country', null)
  if ((staff ?? []).length) await admin.from('notifications').insert((staff as any[]).map(p => ({ user_id: p.id, type: 'club_request', message: `${me.name || 'An investor'} asked to add another club: ${clubName}, ${city}.` }))).then(() => {}, () => {})
  return { ok: true, id: data.id }
}

// Copy a club's set-up onto a new club: courts (with their prices), opening hours, cancellation rule, memberships and
// weekly-game settings. Each part on its own, so one that fails doesn't stop the rest.
export async function copySetup(admin: any, from: string, to: string, courts: number): Promise<string[]> {
  const done: string[] = []
  try {
    const { data: src } = await admin.from('courts').select('type, sport, surface, is_indoor, price_per_hour, price_per_hour_peak').eq('venue_slug', from).eq('is_active', true).order('name')
    const { count } = await admin.from('courts').select('id', { count: 'exact', head: true }).eq('venue_slug', to)
    const rows = copyCourts((src ?? []) as any[], courts).map(c => ({ ...c, venue_slug: to }))
    if (rows.length && !count) { const { error } = await admin.from('courts').insert(rows); if (!error) done.push('Court prices') }
  } catch { /* skip */ }
  try {
    const { data: s } = await admin.from('venue_settings').select('hours').eq('venue_slug', from).maybeSingle()
    if (s?.hours) { const { error } = await admin.from('venue_settings').upsert({ venue_slug: to, hours: s.hours }, { onConflict: 'venue_slug' }); if (!error) done.push('Opening hours') }
  } catch { /* skip */ }
  try {
    const { data: r } = await admin.from('cancellation_rules').select('free_hours, after_action').eq('venue_slug', from).maybeSingle()
    if (r) { const { error } = await admin.from('cancellation_rules').upsert({ venue_slug: to, free_hours: r.free_hours, after_action: r.after_action }, { onConflict: 'venue_slug' }); if (!error) done.push('Cancellation rule') }
  } catch { /* skip */ }
  try {
    const { data: plans } = await admin.from('club_plans').select('key, name, price, discount_percent, booking_window_days, perks, active, sort').eq('venue_slug', from)
    const { count } = await admin.from('club_plans').select('id', { count: 'exact', head: true }).eq('venue_slug', to)
    if ((plans ?? []).length && !count) { const { error } = await admin.from('club_plans').insert((plans as any[]).map(p => ({ ...p, venue_slug: to }))); if (!error) done.push('Memberships') }
  } catch { /* skip */ }
  try {
    const { data: w } = await admin.from('regular_settings').select('enabled, peak_court_cap').eq('venue_slug', from).maybeSingle()
    if (w) { const { error } = await admin.from('regular_settings').upsert({ venue_slug: to, enabled: w.enabled, peak_court_cap: w.peak_court_cap }, { onConflict: 'venue_slug' }); if (!error) done.push('Weekly games') }
  } catch { /* skip */ }
  return done
}

// Platform approval of an existing investor's "Add another club": the club joins their account (no invite, no new
// password), the set-up is copied if they asked, and they're told.
export async function grantNewClub(admin: any, req: { id: string; requested_by: string; copy_from: string | null; courts: number | null; club_name: string }, slug: string): Promise<{ copied: string[] }> {
  await addAccess(admin, req.requested_by, slug)
  const copied = req.copy_from ? await copySetup(admin, req.copy_from, slug, req.courts ?? 0) : []
  await admin.from('notifications').insert({ user_id: req.requested_by, type: 'club_added', message: `${req.club_name} is approved and added to your clubs.${copied.length ? ` Copied: ${copied.join(', ').toLowerCase()}.` : ''} Tap it in the club row to set it up.` }).then(() => {}, () => {})
  return { copied }
}

// ---- Managers' clubs (C2) ----
export async function setManagerClubs(admin: any, investor: { id: string; role: string; managedVenue: string | null }, managerId: unknown, wanted: unknown): Promise<{ ok: true; clubs: string[] } | Fail> {
  if (investor.role !== 'admin') return fail(403, 'Only an investor can change which clubs a manager runs.')
  if (typeof managerId !== 'string' || !Array.isArray(wanted)) return fail(400, 'Invalid request.')
  const mine = await accessOf(admin, investor.id)
  if (!mine) return NOT_ON
  const investorClubs = Array.from(new Set([...(investor.managedVenue ? [investor.managedVenue] : []), ...mine]))
  const { data: m } = await admin.from('profiles').select('id, role, managed_venue_slug').eq('id', managerId).maybeSingle()
  if (!m || m.role !== 'staff') return fail(404, "That manager can't be found.")
  const current = Array.from(new Set([...(m.managed_venue_slug ? [m.managed_venue_slug] : []), ...((await accessOf(admin, managerId)) ?? [])]))
  if (!current.some(s => investorClubs.includes(s))) return fail(403, "That manager doesn't work at any of your clubs.")
  const plan = nextManagerClubs(current, investorClubs, (wanted as unknown[]).filter((s): s is string => typeof s === 'string'))
  if ('error' in plan) return fail(400, plan.error)
  const remove = current.filter(s => !plan.clubs.includes(s))
  if (remove.length) await admin.from('club_access').delete().eq('user_id', managerId).in('venue_slug', remove)
  await admin.from('club_access').upsert(plan.clubs.map(s => ({ user_id: managerId, venue_slug: s })), { onConflict: 'user_id,venue_slug', ignoreDuplicates: true })
  // The club they're looking at must still be one of theirs.
  if (!plan.clubs.includes(m.managed_venue_slug)) await admin.from('profiles').update({ managed_venue_slug: plan.clubs[0], managed_country: null }).eq('id', managerId)
  return { ok: true, clubs: plan.clubs }
}

// Which of the investor's clubs each of these managers runs, for the Team page.
export async function managersClubs(admin: any, ids: string[]): Promise<Record<string, string[]>> {
  if (!ids.length) return {}
  const { data, error } = await admin.from('club_access').select('user_id, venue_slug').in('user_id', ids)
  if (error) return {}
  const out: Record<string, string[]> = {}
  for (const r of (data ?? []) as any[]) (out[r.user_id] ??= []).push(r.venue_slug)
  return out
}

// ---- Leaderboard (A1): this week, money, how full, games, change on last week, for each club ----
const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
export async function loadLeaderboard(admin: any, slugs: string[], nowMs = Date.now()): Promise<Ranked[]> {
  const settings = await loadVenueSettings(admin)
  const out: Ranked[] = []
  for (const slug of slugs) {
    const today = venueClock(slug, nowMs).date
    const monday = addDays(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7))
    const from = addDays(monday, -7)
    const { data: courts } = await admin.from('courts').select('id').eq('venue_slug', slug).eq('is_active', true)
    const courtIds = ((courts ?? []) as any[]).map(c => c.id as string)
    let bookings: TabBooking[] = []
    if (courtIds.length) {
      for (let page = 0; page < 20; page++) {
        const { data } = await admin.from('bookings').select('id, date, status, price_nzd, payment_method, refund_cents, start_time, end_time, coach_id, regular_id, offer_id, notes, user_id')
          .in('court_id', courtIds).gte('date', from).lte('date', today).in('status', ['confirmed', 'completed']).order('id').range(page * 1000, page * 1000 + 999)
        bookings = bookings.concat((data ?? []) as TabBooking[])
        if ((data ?? []).length < 1000) break
      }
    }
    const week = weekFor(settings, slug)
    const capacity: Record<string, number> = {}
    for (let d = from; d <= today; d = addDays(d, 1)) { const h = dayHours(week, d); capacity[d] = h ? Math.max(0, toMin(h.close) - toMin(h.open)) * courtIds.length : 0 }
    const t = computeMoneyTab({ period: 'week', today, bookings, openPlay: new Set(), viaLink: new Set(), capacity, monthlyCosts: null })
    out.push({ slug, name: nameOf(slug), money: t.money, prevMoney: t.prevMoney, change: t.moneyChange, full: t.full, games: t.bookings, currency: currencyForVenueSlug(slug) })
  }
  return out
}
