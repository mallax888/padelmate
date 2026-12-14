// Server-only: the five starter ideas (lib/ideas.ts) in the database (064_club_ideas.sql). Reads return an empty list
// when the 064 change hasn't been run, so the rest of the app just carries on without them.
import { venueClock } from '@/lib/today'
import { createAdminClient } from '@/lib/supabase-admin'
import { VENUES } from '@/lib/venues'
import { addDays, clock, IDEA_WEEKS, happyHourChange, runningIdea, type ClubIdea, type IdeaKind, type IdeaSettings } from '@/lib/ideas'

export async function loadClubIdeas(admin: any, venueSlugs?: string[] | null): Promise<ClubIdea[]> {
  let q = admin.from('club_ideas').select('id, venue_slug, kind, settings, status, starts_on, ends_on, price_test_id, created_at').in('status', ['trying', 'kept'])
  if (venueSlugs) q = q.in('venue_slug', venueSlugs)
  const { data, error } = await q
  if (error) return []
  return ((data ?? []) as any[]).map(i => ({ ...i, settings: i.settings ?? {} })) as ClubIdea[]
}

export async function ideasReady(admin: any): Promise<boolean> {
  const { error } = await admin.from('club_ideas').select('id').limit(1)
  return !error
}

// The club's usual off-peak price, for the happy hour wording and its price test.
export async function clubBasePrice(admin: any, slug: string): Promise<number | null> {
  const { data } = await admin.from('courts').select('price_per_hour').eq('venue_slug', slug).eq('is_active', true)
  const prices = ((data ?? []) as any[]).map(c => Number(c.price_per_hour)).filter(n => n > 0)
  return prices.length ? Math.min(...prices) : null
}

// "Try it": the idea runs from today for four weeks. Happy hour also starts a price test, so the booking screen and
// the server's price check apply it exactly like any other tested price.
export async function startIdea(admin: any, slug: string, kind: IdeaKind, settings: IdeaSettings, byId: string, nowMs = Date.now()): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const today = venueClock(slug, nowMs).date
  const running = (await loadClubIdeas(admin, [slug])).find(i => i.kind === kind)
  if (running) return { ok: false, status: 409, error: 'That idea is already running.' }
  const ends = addDays(today, IDEA_WEEKS * 7 - 1)
  let priceTestId: string | null = null
  if (kind === 'happy_hour') {
    const price = await clubBasePrice(admin, slug)
    if (!price) return { ok: false, status: 400, error: 'Add your courts and prices first.' }
    const change = happyHourChange(price, settings.percent ?? 20)
    const { data: t, error } = await admin.from('price_tests').insert({
      venue_slug: slug, kind: 'quiet', title: `Happy hour: ${settings.percent}% off weekdays ${clock(settings.start!)} – ${clock(settings.end!)}`, court_id: null,
      days: [1, 2, 3, 4, 5], start_time: settings.start, end_time: settings.end, change_per_hour: change,
      status: 'trying', starts_on: today, ends_on: ends, created_by: byId,
    }).select('id').single()
    if (error || !t) return { ok: false, status: 500, error: 'Could not start happy hour. Please try again.' }
    priceTestId = t.id
  }
  const { error } = await admin.from('club_ideas').insert({ venue_slug: slug, kind, settings, status: 'trying', starts_on: today, ends_on: ends, price_test_id: priceTestId, created_by: byId })
  if (error) {
    if (priceTestId) await admin.from('price_tests').delete().eq('id', priceTestId)
    return { ok: false, status: /club_ideas/.test(String(error.message)) ? 503 : 500, error: "Ideas aren't switched on yet. Run the 064 database change first." }
  }
  // A manager's suggestion for this idea is now done.
  await admin.from('idea_suggestions').update({ status: 'done' }).eq('venue_slug', slug).eq('kind', kind).eq('status', 'waiting')
  return { ok: true }
}

// "Keep it" makes it permanent; "Stop" ends it today (and its price test with it).
export async function endIdea(admin: any, slug: string, id: string, action: 'keep' | 'stop', nowMs = Date.now()): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const { data: i } = await admin.from('club_ideas').select('id, status, starts_on, price_test_id').eq('id', id).eq('venue_slug', slug).maybeSingle()
  if (!i || i.status === 'stopped') return { ok: false, status: 404, error: 'That idea has already ended.' }
  const today = venueClock(slug, nowMs).date, yesterday = addDays(today, -1)
  const fields = action === 'keep' ? { status: 'kept', ends_on: null } : { status: 'stopped', ends_on: yesterday < i.starts_on ? addDays(i.starts_on, -1) : yesterday }
  const { error } = await admin.from('club_ideas').update(fields).eq('id', i.id)
  if (error) return { ok: false, status: 500, error: 'Could not save. Please try again.' }
  if (i.price_test_id) await admin.from('price_tests').update(fields).eq('id', i.price_test_id)
  return { ok: true }
}

export async function waitingSuggestions(admin: any, slug: string): Promise<{ kind: IdeaKind; by: string | null }[]> {
  const { data, error } = await admin.from('idea_suggestions').select('kind, suggested_by, profiles:suggested_by(full_name, nickname)').eq('venue_slug', slug).eq('status', 'waiting')
  if (error) return []
  const seen = new Set<string>()
  return ((data ?? []) as any[]).filter(r => !seen.has(r.kind) && seen.add(r.kind)).map(r => ({ kind: r.kind, by: r.profiles?.nickname ?? r.profiles?.full_name?.split(' ')[0] ?? null }))
}

// Welcome drink: marks the bookings in Next up whose booker has never played at this club before.
export async function markFirstVisits<T extends { id: string; firstVisit?: boolean }>(admin: any, slug: string, courtIds: string[], today: string, rows: T[]): Promise<T[]> {
  if (!rows.length || !courtIds.length || !runningIdea(await loadClubIdeas(admin, [slug]), slug, 'welcome', today)) return rows
  const { data: mine } = await admin.from('bookings').select('id, user_id, date, start_time').in('id', rows.map(r => r.id))
  const users = Array.from(new Set(((mine ?? []) as any[]).map(b => b.user_id).filter(Boolean)))
  if (!users.length) return rows
  const { data: before } = await admin.from('bookings').select('id, user_id, date, start_time').in('user_id', users).in('court_id', courtIds).eq('status', 'confirmed').lte('date', today)
  const earlier = (b: any) => ((before ?? []) as any[]).some(x => x.user_id === b.user_id && x.id !== b.id && (x.date < b.date || (x.date === b.date && x.start_time < b.start_time)))
  const first = new Set(((mine ?? []) as any[]).filter(b => b.user_id && !earlier(b)).map(b => b.id))
  return rows.map(r => (first.has(r.id) ? { ...r, firstVisit: true } : r))
}

// A new player who signed up with a friend's link: remembered so both get credit after the friend's first game
// (lib/ideas-jobs.ts). Only while the club runs "Bring a friend", never for yourself, and once per new player.
export async function recordReferral(referrerId: string, slug: string, friendId: string): Promise<boolean> {
  if (referrerId === friendId || !VENUES.some(v => v.slug === slug)) return false
  const admin = createAdminClient() as any
  if (!runningIdea(await loadClubIdeas(admin, [slug]), slug, 'bring_friend', venueClock(slug, Date.now()).date)) return false
  const { data: who } = await admin.from('profiles').select('id').eq('id', referrerId).maybeSingle()
  if (!who) return false
  const { error } = await admin.from('referrals').insert({ venue_slug: slug, referrer_id: referrerId, friend_id: friendId })
  return !error
}
