import { gameHasEnded } from '@/lib/game-over'
import { keepClubAccountsOut } from '@/lib/club-guard'
import { loadRegularRules, prepayReady } from '@/lib/regulars'
import { runOver } from '@/lib/regulars-rules'
import { createServerClient } from '@/lib/supabase-server'
import Link from 'next/link'
import BigTitle, { TitleButton, titleButtonStyle } from '@/components/ui/BigTitle'
import MyBookingsList from '@/components/booking/MyBookingsList'
import { walletReady } from '@/lib/wallet-server'
import { giftBalanceAt } from '@/lib/gift-cards-server'
import { loadRules } from '@/lib/cancellation-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { stripeDashboardBase } from '@/lib/stripe'
import { loadVenueSettings } from '@/lib/venue-settings'
import { venueInstant, timezoneForVenueSlug } from '@/lib/timezone'
import { localDateStr } from '@/lib/utils'
import { effectivePlans, planOf } from '@/lib/plan-rules'
import { loadPlanRows } from '@/lib/club-plans'
import { syncClubs } from '@/lib/clubs-sync'
import { hireViews } from '@/lib/hire-server'

export const metadata = { title: 'My bookings' }
export default async function MyBookingsPage({ searchParams }: { searchParams?: { open?: string; payment?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/mybookings')
  const { data: { session } } = await supabase.auth.getSession()
  const [{ data: bookingRows }, { data: profile }, { data: splitRequests }, { data: outgoingSplits }, { data: joinedGames }, { data: refundedShares }, venueSettings] = await Promise.all([
    supabase
      .from('bookings')
      .select('*, courts(*)')
      .eq('user_id', session!.user.id)
      .order('date', { ascending: true })
      .order('start_time', { ascending: true }),
    createAdminClient().from('profiles').select('*').eq('id', session!.user.id).single(),
    supabase
      .from('booking_splits')
      .select('*, bookings(date, start_time, end_time, created_at, courts(name, type, venue_slug)), profiles!booking_splits_invited_by_fkey(nickname, full_name)')
      .eq('user_id', session!.user.id)
      .eq('status', 'pending'),
    supabase
      .from('booking_splits')
      .select('*, profiles!booking_splits_user_id_fkey(nickname, full_name)')
      .eq('invited_by', session!.user.id),
    supabase
      .from('booking_splits')
      .select('*, bookings(*, courts(*), booking_splits(user_id, status, profiles!booking_splits_user_id_fkey(nickname, full_name))), profiles!booking_splits_invited_by_fkey(nickname, full_name)')
      .eq('user_id', session!.user.id)
      .eq('status', 'paid'),
    supabase
      .from('booking_splits')
      .select('*, bookings(date, start_time, end_time, courts(name, type, venue_slug)), profiles!booking_splits_invited_by_fkey(nickname, full_name)')
      .eq('user_id', session!.user.id)
      .eq('status', 'refunded'),
    loadVenueSettings(supabase),
  ])
  // Lessons (a booking with a coach on it) read "Court 1 — Lesson with Sam Rivera" wherever the court's type shows.
  const coachIds = Array.from(new Set(((bookingRows ?? []) as any[]).map(b => b.coach_id).filter(Boolean)))
  const { data: coachRows } = coachIds.length ? await (createAdminClient() as any).from('coaches').select('id, name').in('id', coachIds) : { data: [] }
  const coachName = new Map(((coachRows ?? []) as any[]).map(c => [c.id, c.name]))
  const bookings = ((bookingRows ?? []) as any[]).map(b => (b.coach_id && coachName.has(b.coach_id) && b.courts ? { ...b, courts: { ...b.courts, type: `Lesson with ${coachName.get(b.coach_id)}` } } : b))
  // Times the player is waiting on (empty if the waitlist table isn't there yet), their active weekly regulars (empty if
  // the table isn't there yet), whether unpaid shares have a deadline (once the share-deadline change is run) and whether
  // pay-ahead is on. Four independent reads, so they go out together.
  const [waitRes, regRes, sharesProbe, prepayOn] = await Promise.all([
    (supabase as any)
      .from('waitlist')
      .select('id, venue_slug, date, start_time, duration_minutes, status')
      .eq('user_id', session!.user.id)
      .in('status', ['waiting', 'notified'])
      .gte('date', localDateStr(new Date(Date.now() - 24 * 3600 * 1000)))
      .order('date', { ascending: true })
      .order('start_time', { ascending: true }),
    (supabase as any)
      .from('regulars')
      .select('id, venue_slug, start_time, duration_minutes, start_date, weeks, clash_dates, status')
      .eq('user_id', session!.user.id)
      .eq('status', 'active')
      .order('start_date', { ascending: true }),
    (supabase as any).from('booking_splits').select('covered_by').limit(1),
    prepayReady(supabase as any),
  ]) as [any, any, any, boolean]
  // Runs still going, or that can still be added to. Runs that have finished are under Past, like any other game.
  const regulars = (regRes.error ? [] : ((regRes.data ?? []) as any[])).filter(x => !runOver(x, timezoneForVenueSlug(x.venue_slug), Date.now()))
  const regularRules = regulars.length ? await loadRegularRules(supabase as any) : {}
  const keepOffAt = Object.keys(regularRules).filter(slug => !regularRules[slug].enabled)
  const sharesOn = !sharesProbe.error
  // Bookings made before the share deadline existed are exempt from it. That flag is
  // read separately (not in the main query above) so a database without the column
  // can't break the list of shares you owe.
  // A game that is over owes nothing: an unpaid share on it is not shown as owed, it only shows in Past.
  const isOver = (s: any) => !!(s.bookings?.date && gameHasEnded(s.bookings.date, s.bookings.end_time ?? s.bookings.start_time, s.bookings.courts?.venue_slug, Date.now()))
  const pastUnpaid: any[] = (splitRequests ?? []).filter(isOver)
  let splitReqs: any[] = (splitRequests ?? []).filter((s: any) => !isOver(s))
  if (sharesOn && splitReqs.length > 0) {
    const { data: flags } = await (supabase as any).from('bookings').select('id, share_deadline_exempt').in('id', splitReqs.map((s: any) => s.booking_id))
    const exempt = new Set(((flags ?? []) as any[]).filter(f => f.share_deadline_exempt).map(f => f.id))
    splitReqs = splitReqs.map((s: any) => (exempt.has(s.booking_id) && s.bookings ? { ...s, bookings: { ...s.bookings, share_deadline_exempt: true } } : s))
  }
  // A link to a game that's no longer on (?open=<booking id>, e.g. an old "Pay your share" email for a game that was
  // since cancelled): say so plainly instead of dropping them at the top of the page. Only for someone who was in it.
  let openGone: { date: string; time: string; court: string; status: string } | null = null
  const openId = searchParams?.open ?? ''
  if (/^[0-9a-f-]{36}$/.test(openId)) {
    const admin = createAdminClient() as any
    const { data: g } = await admin.from('bookings').select('id, user_id, status, date, start_time, courts(name)').eq('id', openId).maybeSingle()
    if (g && g.status === 'cancelled') {
      const mine = g.user_id === session!.user.id || !!(await admin.from('booking_splits').select('id').eq('booking_id', g.id).eq('user_id', session!.user.id).limit(1)).data?.length
      if (mine) openGone = { date: g.date, time: String(g.start_time).slice(0, 5), court: g.courts?.name ?? 'Court', status: g.status }
    }
  }
  const nowMs = Date.now()
  // Racket and ball hire (078) for games still to come: yours, and ones you've paid a share of.
  const upcomingGames = [...((bookingRows ?? []) as any[]), ...((joinedGames ?? []) as any[]).map((j: any) => j.bookings)]
    .filter((g: any) => g && g.status === 'confirmed' && !gameHasEnded(g.date, g.end_time ?? g.start_time, g.courts?.venue_slug, nowMs))
  const hire = (await hireViews(createAdminClient(), upcomingGames, session!.user.id, nowMs).catch(err => { console.error('Could not load hire', err); return null })) ?? {}
  const waits = ((waitRes.error ? [] : waitRes.data ?? []) as any[])
    .filter(w => venueInstant(w.date, String(w.start_time).slice(0, 5) + ':00', timezoneForVenueSlug(w.venue_slug)).getTime() > nowMs)
  // Their plan at their home club: its name, and how many days ahead they can book.
  const home: string | null = (profile as any)?.home_venue_slug ?? null
  const mp = home ? planOf(effectivePlans(await loadPlanRows(supabase as any, [home]), home), (profile as any)?.membership_tier) : null
  const [walletOn, walletCents] = await Promise.all([walletReady(createAdminClient()), home ? giftBalanceAt(createAdminClient(), session!.user.id, home) : Promise.resolve(0)])
  const memberPlan = mp ? { name: mp.name, windowDays: mp.windowDays } : null

  return (
    <div>
      {/* No Book button while "You're booked!" is showing: straight after paying it reads as if the booking didn't work. */}
      <BigTitle action={searchParams?.payment === 'success' ? undefined : <Link href="/book" data-testid="new-booking" className={TitleButton} style={titleButtonStyle}>Book<span className="hidden sm:inline">&nbsp;a court</span></Link>}>My bookings</BigTitle>
      <MyBookingsList keepOffAt={keepOffAt} walletOn={walletOn} walletCents={walletCents} openGone={openGone} hire={hire} bookings={bookings ?? []} profile={profile!} splitRequests={splitReqs} pastUnpaid={pastUnpaid} pastRefunded={(refundedShares ?? []) as any} outgoingSplits={outgoingSplits ?? []} joinedGames={joinedGames ?? []} currentUserId={session!.user.id} stripeDashboardBase={stripeDashboardBase()} venueSettings={venueSettings} waits={waits} regulars={regulars} sharesOn={sharesOn} prepayOn={prepayOn} plan={memberPlan} rules={await loadRules(createAdminClient())} />
    </div>
  )
}
