import { venueClock } from '@/lib/today'
import { VENUES } from '@/lib/venues'
import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import BookingFlow from '@/components/booking/BookingFlow'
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
  // Their own profile, contact details included (other players can't read those).
  const { data: profile } = await createAdminClient()
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single()

  // The split picker used to load every profile in the database, alphabetically,
  // and render all of them -- fine at a dozen members, a scroll of strangers
  // once 36 clubs across three countries are live. Instead: the people this
  // member has actually split a court with, which booking_splits already
  // records, counted in both directions (courts they organised and courts they
  // were invited to). Anyone else is found by name via /api/players/search.
  const { data: splitRows } = await supabase
    .from('booking_splits')
    .select('user_id, invited_by')
    .or(`invited_by.eq.${userId},user_id.eq.${userId}`)
    .order('created_at', { ascending: false })
    .limit(200)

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

  const { data: partnerProfiles } = partnerIds.length
    ? await supabase.from('profiles').select('id, full_name, nickname').in('id', partnerIds)
    : { data: [] }

  const recentPlayers = partnerIds.flatMap(id => {
    const p = (partnerProfiles ?? []).find(x => x.id === id)
    return p ? [{ ...p, splitCount: tally.get(id)! }] : []
  })

  // The player's own waits (RLS lets them read only theirs). If the table isn't
  // there yet the waitlist simply stays off and full times read "Taken", as before.
  const waitRes: any = await (supabase as any)
    .from('waitlist')
    .select('id, venue_slug, date, start_time, duration_minutes, status, notified_at')
    .eq('user_id', userId)
    .in('status', ['waiting', 'notified'])
    .gte('date', localDateStr(new Date(Date.now() - 24 * 3600 * 1000)))
  const waitlistOn = !waitRes.error

  // Weekly regulars: on once their tables exist, with each club's own rules.
  const regularsProbe: any = await (supabase as any).from('regulars').select('id').limit(1)
  const regularsOn = !regularsProbe.error
  const regularRules = regularsOn ? await loadRegularRules(supabase) : {}
  const prepayOn = regularsOn && (await prepayReady(supabase as any))
  const nowMs = Date.now()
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
  const waitPrefill = told
    ? { venueSlug: told.venue_slug as string, date: told.date as string, durationMinutes: told.duration_minutes as number }
    : usualPrefill

  // Offers open right now (the player's own session sees only open ones). Tapping an
  // offer notification opens on the one at their home club, else the newest.
  const offers = await loadOpenOffers(supabase as any, nowMs)
  const plans = (await loadPlanRows(supabase as any)) ?? []
  const mine = offers.filter(o => o.venue_slug === (profile as any)?.home_venue_slug)
  const pick = (mine.length ? mine : offers).slice().sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0]
  const offerPrefill = pick ? { venueSlug: pick.venue_slug, date: pick.date } : null

  return (
    <div>
      <BookingFlow
        header={<div className="mb-6"><h1 className="text-2xl font-semibold">Book a court</h1><p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>Select a date, court and time to make your booking</p></div>}
        liveSlugs={await liveClubSlugs()} soonSlugs={await soonClubSlugs()} myClubWaits={await myClubWaits(createAdminClient(), userId)} courts={courts ?? []} profile={profile!} userId={userId} recentPlayers={recentPlayers} venueSettings={venueSettings} rules={await loadRules(createAdminClient())}
        waits={waits} waitlistOn={waitlistOn} waitPrefill={waitPrefill}
        regularsOn={regularsOn} prepayOn={prepayOn} regularRules={regularRules} offers={offers} offerPrefill={offerPrefill} plans={plans} priceTests={await loadPriceTests(createAdminClient())} todayStr={venueClock(((profile as any)?.home_venue_slug ?? 'auckland-takapuna') as string, Date.now()).date} />
    </div>
  )
}
