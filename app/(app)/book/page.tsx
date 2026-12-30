import { venueClock } from '@/lib/today'
import { VENUES } from '@/lib/venues'
import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import BookingFlow from '@/components/booking/BookingFlow'
import { areaFromRequest } from '@/lib/your-area-server'
import { liveClubSlugs, soonClubSlugs } from '@/lib/live-clubs'
import { myClubWaits } from '@/lib/club-waitlist'
import { loadVenueSettings } from '@/lib/venue-settings'
import { loadRegularRules, prepayReady } from '@/lib/regulars'
import { venueInstant, timezoneForVenueSlug } from '@/lib/timezone'
import { localDateStr } from '@/lib/utils'
import { loadOpenOffers } from '@/lib/offers'
import { loadPlanRows } from '@/lib/club-plans'
import { loadRules } from '@/lib/cancellation-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadPriceTests } from '@/lib/price-tests-server'
import { loadClubIdeas } from '@/lib/ideas-server'
import { readBusyDays, type BusyDays } from '@/lib/court-busy'
import { BOOK_AHEAD_DAYS } from '@/lib/plan-rules'

export const metadata = { title: 'Book a court' }

// How many past split partners to hand the booking flow. The picker shows the
// first few and everyone else is reachable through search, so this only needs
// to be deep enough to cover a regular group.
const RECENT_PARTNER_LIMIT = 12

export default async function BookPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/book')
  const [{ data: courts }, { data: { session } }, venueSettings] = await Promise.all([
    supabase.from('courts').select('*').eq('is_active', true),
    supabase.auth.getSession(),
    loadVenueSettings(supabase),
  ])
  const userId = session!.user.id
  const admin = createAdminClient()
  const nowMs = Date.now()

  // Reads that don't depend on each other go side by side, not one after another: each is a trip to the database,
  // and a dozen in a row is a wait a player on a phone feels.
  const [
    { data: profile }, { data: splitRows }, waitRes, regularsProbe, offers, planRows,
    liveSlugs, soonSlugs, clubWaits, rules, priceTests, clubIdeas,
  ] = await Promise.all([
    // Their own profile, contact details included (other players can't read those).
    admin.from('profiles').select('*').eq('id', userId).single(),
    // The split picker used to load every profile in the database, alphabetically,
    // and render all of them -- fine at a dozen members, a scroll of strangers
    // once 36 clubs across three countries are live. Instead: the people this
    // member has actually split a court with, which booking_splits already
    // records, counted in both directions (courts they organised and courts they
    // were invited to). Anyone else is found by name via /api/players/search.
    supabase.from('booking_splits').select('user_id, invited_by')
      .or(`invited_by.eq.${userId},user_id.eq.${userId}`)
      .order('created_at', { ascending: false })
      .limit(200),
    // The player's own waits (RLS lets them read only theirs). If the table isn't
    // there yet the waitlist simply stays off and full times read "Taken", as before.
    (supabase as any).from('waitlist')
      .select('id, venue_slug, date, start_time, duration_minutes, status, notified_at')
      .eq('user_id', userId)
      .in('status', ['waiting', 'notified'])
      .gte('date', localDateStr(new Date(nowMs - 24 * 3600 * 1000))) as Promise<any>,
    // Weekly regulars: on once their tables exist, with each club's own rules.
    (supabase as any).from('regulars').select('id').limit(1) as Promise<any>,
    // Offers open right now (the player's own session sees only open ones).
    loadOpenOffers(supabase as any, nowMs),
    loadPlanRows(supabase as any),
    liveClubSlugs(), soonClubSlugs(), myClubWaits(admin, userId), loadRules(admin), loadPriceTests(admin), loadClubIdeas(admin),
  ])
  const plans = planRows ?? []

  const tally = new Map<string, number>()
  for (const row of splitRows ?? []) {
    const other = row.invited_by === userId ? row.user_id : row.invited_by
    if (!other || other === userId) continue
    tally.set(other, (tally.get(other) ?? 0) + 1)
  }
  // Most-played-with first, so a regular four surfaces ahead of a one-off.
  const partnerIds = Array.from(tally.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, RECENT_PARTNER_LIMIT)
    .map(([id]) => id)

  const regularsOn = !regularsProbe.error

  // The club the booking opens on (as the booking flow decides it: their home club if it's taking bookings, else the
  // only club that is) and the days it shows first, with their taken slots, so those come with the page: the
  // Quiet/Busy labels show at once and a tapped day's times need no wait.
  const live = VENUES.filter(v => (liveSlugs ? liveSlugs.includes(v.slug) : v.isLive))
  const homeSlug = ((profile as any)?.home_venue_slug ?? null) as string | null
  const opensOn = live.find(v => v.slug === homeSlug) ?? (live.length === 1 ? live[0] : null)
  const busyFor = async (): Promise<BusyDays | null> => {
    if (!opensOn) return null
    const ids = (courts ?? []).filter((c: any) => c.venue_slug === opensOn.slug).map((c: any) => c.id)
    const first = venueClock(opensOn.slug, nowMs).date
    const n = BOOK_AHEAD_DAYS
    const dates = Array.from({ length: n }, (_, i) => { const t = new Date(first + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + i); return t.toISOString().slice(0, 10) })
    try { return { venue: opensOn.slug, dates, rows: await readBusyDays(supabase, ids, dates) } } catch { return null }
  }
  const [{ data: partnerProfiles }, regularRules, prepayOn, initialBusy] = await Promise.all([
    partnerIds.length ? supabase.from('profiles').select('id, full_name, nickname, skill_level, home_venue_slug').in('id', partnerIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null; nickname: string | null; skill_level?: string | null; home_venue_slug?: string | null }[] }),
    regularsOn ? loadRegularRules(supabase) : Promise.resolve({}),
    regularsOn ? prepayReady(supabase as any) : Promise.resolve(false),
    busyFor(),
  ])

  const recentPlayers = partnerIds.flatMap(id => {
    const p = (partnerProfiles ?? []).find(x => x.id === id)
    return p ? [{ ...p, splitCount: tally.get(id)! }] : []
  })

  const waits = ((waitRes.data ?? []) as any[])
    .filter(w => venueInstant(w.date, String(w.start_time).slice(0, 5) + ':00', timezoneForVenueSlug(w.venue_slug)).getTime() > nowMs)
  // Tapping "a court just opened" opens on the most recent time they were told about.
  const told = waits.filter(w => w.status === 'notified').sort((a, b) => String(b.notified_at ?? '').localeCompare(String(a.notified_at ?? '')))[0]
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  // "Book your usual" on the Home screen: that club, day and length, and (when sent) the time and court, so it opens on
  // Check and pay. A day tapped in "This week" sends no time, so the time is left to pick.
  const uSlug = one(searchParams?.u), uDate = one(searchParams?.ud), uMin = Number(one(searchParams?.um))
  const uTime = one(searchParams?.ut), uCourt = one(searchParams?.uc)
  const usualPrefill = uSlug && VENUES.some(v => v.slug === uSlug) && uDate && /^\d{4}-\d{2}-\d{2}$/.test(uDate) && [30, 60, 90, 120].includes(uMin)
    ? { venueSlug: uSlug, date: uDate, durationMinutes: uMin, ...(uTime && /^\d{2}:\d{2}$/.test(uTime) ? { time: uTime, courtName: uCourt ? uCourt.slice(0, 60) : null } : {}) } : null
  // A link that names the club and day (Book your usual, a day on Home, one waiting-list time) always wins.
  const waitPrefill = usualPrefill ?? (told
    ? { venueSlug: told.venue_slug as string, date: told.date as string, durationMinutes: told.duration_minutes as number }
    : null)

  // Tapping an offer notification opens on the one at their home club, else the newest.
  const mine = offers.filter(o => o.venue_slug === (profile as any)?.home_venue_slug)
  const pick = (mine.length ? mine : offers).slice().sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0]
  const offerPrefill = pick ? { venueSlug: pick.venue_slug, date: pick.date } : null

  return (
    <div>
      <BookingFlow
        header={<div className="mb-6"><h1 className="page-title">Book a court</h1><p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>Select a date, court and time to make your booking</p></div>}
        liveSlugs={liveSlugs} soonSlugs={soonSlugs} myClubWaits={clubWaits} courts={courts ?? []} profile={profile!} userId={userId} recentPlayers={recentPlayers} venueSettings={venueSettings} rules={rules}
        waits={waits} waitlistOn={!waitRes.error} waitPrefill={waitPrefill}
        regularsOn={regularsOn} prepayOn={prepayOn} regularRules={regularRules} offers={offers} offerPrefill={offerPrefill} area={areaFromRequest((profile as any)?.home_venue_slug)} plans={plans} priceTests={priceTests} clubIdeas={clubIdeas} initialBusy={initialBusy} todayStr={venueClock(((profile as any)?.home_venue_slug ?? 'auckland-takapuna') as string, Date.now()).date} />
    </div>
  )
}
