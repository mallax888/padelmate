import { fmtClock } from '@/lib/clock'
import { pickAdminClub } from '@/lib/admin-club-server'
import { walkInName } from '@/lib/walk-in'
import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadBriefing } from '@/lib/briefing-server'
import { offersReady } from '@/lib/offers'
import { pickFillSlot } from '@/lib/today-actions'
import { COUNTRIES, VENUES, getVenue } from '@/lib/venues'
import { currencyForVenueSlug } from '@/lib/currency'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { isManagerRole, isOwnerRole, modesFor, roleLabel, seesMoney } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'
import { computeCourtDay } from '@/lib/court-day'
import { computeCourtRevenue } from '@/lib/court-revenue'
import { addDaysStr, computeToday, greetingFor, venueClock, type TodayBooking } from '@/lib/today'
import { computeEmptyCourtTime, dueLabel, shareDueMs, splitOverdueShares, summariseUnpaidShares } from '@/lib/money-demand'
import { mapUnpaidShares, unpaidSharesQuery } from '@/lib/unpaid-shares'
import { splitOn } from '@/lib/club-access'
import { markFirstVisits } from '@/lib/ideas-server'
import { loadCheckIn } from '@/lib/checkin-server'
import TodayView, { type TodayViewProps } from '@/components/admin/TodayView'
import PlayerPageNotice from '@/components/admin/PlayerPageNotice'
import { PLAYER_PAGES } from '@/lib/club-guard'
import Link from 'next/link'
import { loadClubPlayers } from '@/lib/club-players-server'
import { filterPlayers, groupBooked, sortFor } from '@/lib/club-players'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { dayHours } from '@/lib/venue-hours'
import { loadGettingStarted } from '@/lib/getting-started-server'
import { allDone, deskTips, ownerSteps } from '@/lib/getting-started'
import { syncClubs } from '@/lib/clubs-sync'
import { deskHires } from '@/lib/hire-server'
import { clubWaiting } from '@/lib/ball-boy-server'

export const metadata = { title: 'Today' }

export const dynamic = 'force-dynamic'

const longDate = (d: string) =>
  new Intl.DateTimeFormat('en-NZ', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'))
const shortWeekday = (d: string) =>
  new Intl.DateTimeFormat('en-NZ', { weekday: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'))

export default async function TodayPage({ searchParams }: { searchParams?: { venue?: string; act?: string; player?: string } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  const { data: profile } = await supabase
    .from('profiles')
    .select('role, nickname, full_name, home_venue_slug, managed_venue_slug, managed_country')
    .eq('id', session!.user.id)
    .single()
  if (!profile || !isManagerRole((profile as any).role)) redirect('/')

  // Same scoping as the dashboard: a club manager sees their own club, a country
  // manager their country's clubs, an unscoped admin everything.
  const managedVenueSlug: string | null = (profile as any).managed_venue_slug ?? null
  const managedCountry: string | null = (profile as any).managed_country ?? null
  const inScope = (slug: string) =>
    managedVenueSlug ? slug === managedVenueSlug
      : managedCountry ? !!COUNTRIES.find(c => c.name === managedCountry)?.regions.includes(getVenue(slug).region)
      : true

  // Independent reads go out together instead of one after another: each round trip to the database costs real time on a phone.
  const [venueSettings, { data: courtRows }] = await Promise.all([
    loadVenueSettings(supabase),
    supabase.from('courts').select('id, name, venue_slug, is_active, price_per_hour, price_per_hour_peak').eq('is_active', true),
  ])
  const withCourts = new Set((courtRows ?? []).map((c: any) => c.venue_slug as string))
  const venues = VENUES.filter(v => withCourts.has(v.slug) && inScope(v.slug)).map(v => ({ slug: v.slug, name: v.name }))

  const firstName = ((profile as any).nickname ?? (profile as any).full_name ?? '').toString().split(' ')[0] || null
  if (venues.length === 0) {
    const owner = isOwnerRole((profile as any).role)
    const setupSlug = managedVenueSlug ?? ((profile as any).home_venue_slug as string | null)
    const clubName = setupSlug ? getVenue(setupSlug).name : null
    return (
      <div className="w-full">
        <h1 className="text-2xl font-extrabold">Today</h1>
        {owner ? (
          <div className="rounded-[20px] p-6 mt-4 text-white" data-testid="welcome-setup" style={{ background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)' }}>
            <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>Welcome{firstName ? `, ${firstName}` : ''}</div>
            <h2 className="text-[26px] font-black leading-tight mt-1" style={{ letterSpacing: '-0.02em' }}>{clubName ? `Let's get ${clubName} ready for bookings` : "Let's get your club ready for bookings"}</h2>
            <p className="text-sm mt-2" style={{ color: '#dbe7ff' }}>None of your clubs have courts set up yet. It takes about five minutes, and today&apos;s bookings will show here as soon as you are done.</p>
            <ol className="mt-4 flex flex-col gap-2 text-[14px] font-bold">
              {['Opening hours', 'Courts and prices', 'Invite your team'].map((t, i) => (
                <li key={t} className="flex items-center gap-3"><span className="flex items-center justify-center rounded-full text-[12px] font-extrabold shrink-0" style={{ width: 26, height: 26, background: '#ffffff', color: '#1d3f8d' }}>{i + 1}</span>{t}</li>
              ))}
            </ol>
            <Link href={setupSlug ? `/admin/setup?venue=${encodeURIComponent(setupSlug)}` : '/admin/setup'} data-testid="welcome-setup-go"
              className="mt-5 flex items-center justify-center rounded-xl text-[15px] font-extrabold w-full sm:w-auto sm:inline-flex sm:px-8" style={{ minHeight: 52, background: '#ffffff', color: '#1d3f8d' }}>Set up your club</Link>
          </div>
        ) : (
          <p className="text-sm mt-3" style={{ color: 'var(--text-muted)' }}>None of your clubs have courts set up yet. Ask the investor to set up the club.</p>
        )}
      </div>
    )
  }

  const wanted = searchParams?.venue
  const home = (profile as any).home_venue_slug as string | null
  const venueSlug = await pickAdminClub(venues.map(v => v.slug), { wanted, managed: managedVenueSlug, home })

  const nowMs = Date.now()
  const clock = venueClock(venueSlug, nowMs)
  // Owners also see yesterday and the fill-gap offer. Neither depends on today's bookings, so they load while those do.
  // Money (yesterday's takings, amounts owed, prices) only in Owner mode: in Manager mode an owner sees what a manager sees.
  const mode = currentMode((profile as any).role)
  const ownerNow = seesMoney((profile as any).role, mode)
  const briefingP = ownerNow ? loadBriefing(createAdminClient(), venueSlug, nowMs).then(v => ({ ok: true as const, v }), (err: unknown) => ({ ok: false as const, err })) : null
  const offersP = ownerNow ? offersReady(createAdminClient()) : null
  // Owners: players who have gone quiet (30 days without a game here), for the "Message them" row in Needs attention.
  const quietP = ownerNow ? loadClubPlayers(createAdminClient(), venueSlug, nowMs).then(({ today, players }) => {
    const q = sortFor(filterPlayers(players, 'quiet', today), 'quiet')
    return q.length ? { count: q.length, names: q.map(p => p.name.split(/\s+/)[0] || p.name), booked: groupBooked(q) } : null
  }).catch(err => { console.error('Could not load quiet players for Today', err); return null }) : null
  offersP?.catch(() => {})
  // The "Getting started" card: loads alongside today's bookings, and never holds up the page if it fails.
  const startP = loadGettingStarted(createAdminClient(), venueSlug, session!.user.id, venueSettings).catch(err => { console.error('Could not load Getting started', err); return null })
  const ballBoyP = clubWaiting(createAdminClient() as any, (profile as any).role, venueSlug).catch(() => null)
  const lastWeek = addDaysStr(clock.date, -7)
  const courts = (courtRows ?? []).filter((c: any) => c.venue_slug === venueSlug)
  const courtIds = courts.map((c: any) => c.id as string)

  const { data: bookingRows } = await supabase
    .from('bookings')
    .select('id, user_id, court_id, date, start_time, end_time, status, price_nzd, notes, profiles(full_name, nickname)')
    .in('court_id', courtIds)
    .in('date', [clock.date, lastWeek])
  const bookings: TodayBooking[] = (bookingRows ?? []).map((b: any) => ({
    id: b.id, user_id: b.user_id, court_id: b.court_id, date: b.date, start_time: b.start_time, end_time: b.end_time,
    status: b.status, price_nzd: b.price_nzd, bookerName: b.profiles?.nickname ?? b.profiles?.full_name ?? walkInName(b.notes)?.name ?? null,
  }))

  const bookingIds = bookings.map(b => b.id)
  // Shares on the club's bookings, read with the service client: the players' own access rule only shows a share to the
  // friend who owes it and the one who booked, so read as the owner it counted only the owner's own games. This page
  // only opens for staff, and only for their own clubs (venueSlug above).
  const club = createAdminClient() as any
  const [{ data: splitRows }, { data: unpaidRows }, { data: seatRows }] = await Promise.all([
    bookingIds.length
      ? club.from('booking_splits').select('booking_id, user_id, status').in('booking_id', bookingIds)
      : Promise.resolve({ data: [] as any[] }),
    unpaidSharesQuery(club, { venueSlug }),
    // Invite links nobody has used yet (needs migration 023; without it this is just empty).
    (club.from('booking_splits') as any)
      .select('id, bookings!inner(date, start_time, status, courts!inner(name, venue_slug))')
      .is('user_id', null).eq('status', 'pending').not('invite_token', 'is', null)
      .eq('bookings.courts.venue_slug', venueSlug).gte('bookings.date', clock.date).limit(200),
  ])

  const isOwner = ownerNow
  // Who may send a reminder: owners, and managers the owner lets see money (the same rule as the remind button's API).
  const canRemind = isOwnerRole((profile as any).role)
    || ((profile as any).role === 'staff' && !!(await club.from('profiles').select('sees_money').eq('id', session!.user.id).maybeSingle()).data?.sees_money)
  const computed = computeToday({ courts, bookings, splits: (splitRows ?? []) as any, today: clock.date, nowMinutes: clock.minutes })
  // Front desk never receives the takings: zeroed here, not just hidden on screen.
  const base = isOwner ? computed : { ...computed, revenue: { today: 0, lastWeek: 0 } }
  // Welcome drink (Ideas): a booker coming for the first time gets "First visit · free drink" so the desk knows.
  const summary = { ...base, nextUp: await markFirstVisits(createAdminClient() as any, venueSlug, courtIds, clock.date, base.nextUp) }
  // Check-in: Arrived on each game in Next up, and games that started with nobody checked in.
  const checkIn = await loadCheckIn(createAdminClient() as any, bookings.filter(b => b.date === clock.date), new Map(courts.map((c: any) => [c.id as string, c.name as string])), clock.minutes, summary.nextUp).catch(() => null)
  const unpaid = summariseUnpaidShares(mapUnpaidShares(unpaidRows), venueSlug, nowMs)
  const week = weekFor(venueSettings, venueSlug)
  const empty = computeEmptyCourtTime(courts as any, bookings.filter(b => b.date === clock.date), venueSlug, nowMs, 1, week)
  const courtDay = computeCourtDay({ courts: courts as any, bookings: bookings.filter(b => b.date === clock.date), date: clock.date, nowMinutes: clock.minutes, week })
  // Owners only: what each court has booked today against what it could earn (front desk never sees money).
  const courtRevenue = isOwner ? computeCourtRevenue({ courts: courts as any, bookings: bookings.filter(b => b.date === clock.date), day: courtDay, date: clock.date }) : null
  // Who is on each court, for the club map: the booker and the friends who have joined.
  const joined = ((splitRows ?? []) as any[]).filter(s => s.user_id && s.status !== 'cancelled')
  const joinedIds = Array.from(new Set(joined.map(s => s.user_id as string)))
  const nameOf = new Map<string, string>()
  if (joinedIds.length > 0) {
    const { data: nm } = await supabase.from('profiles').select('id, full_name, nickname').in('id', joinedIds)
    for (const pr of (nm ?? []) as any[]) nameOf.set(pr.id, pr.nickname ?? pr.full_name ?? '')
  }
  const mins = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
  const mapBookings = bookings.filter(b => b.date === clock.date).map(b => {
    const mine = joined.filter(s => s.booking_id === b.id)
    return {
      id: b.id, courtId: b.court_id, start: mins(b.start_time), end: mins(b.end_time), status: b.status, who: b.bookerName,
      people: b.status === 'blocked' ? [] : [b.bookerName ?? '?', ...mine.map(s => nameOf.get(s.user_id) || '?')].slice(0, 4),
      unpaid: mine.filter(s => s.status === 'pending').length + (b.status === 'pending' ? 1 : 0),
    }
  })
  const liveCount = (courtId: string, date: string) => bookings.filter(b => b.court_id === courtId && b.date === date && b.status !== 'cancelled' && b.status !== 'blocked').length
  const mapCourts = courts.map((c: any) => ({ id: c.id as string, name: c.name as string, today: liveCount(c.id, clock.date), lastWeek: liveCount(c.id, lastWeek) }))
  const hoursToday = dayHours(week, clock.date)
  const closeToday = dayHours(week, clock.date)?.close ?? null

  // Open invite spots in games that start within the next 24 hours.
  const tz = timezoneForVenueSlug(venueSlug)
  const seats = ((seatRows ?? []) as any[])
    .map(r => ({ court: r.bookings?.courts?.name as string, date: r.bookings?.date as string, time: r.bookings?.start_time as string, status: r.bookings?.status as string }))
    .filter(r => r.date && r.status !== 'cancelled' && r.status !== 'blocked')
    .map(r => ({ ...r, at: venueInstant(r.date, r.time, tz).getTime() }))
    .filter(r => r.at > nowMs && r.at <= nowMs + 24 * 3600 * 1000)
    .sort((a, b) => a.at - b.at)
  const soonest = seats[0]
  const soonestLabel = soonest ? `${soonest.court} · ${soonest.date === clock.date ? 'today' : shortWeekday(soonest.date)} ${fmtClock(soonest.time)}` : null

  // Owners see yesterday at a glance; front desk never does (it has takings in it).
  let briefing: { b: any; weekday: string; yesterdayLabel: string; brandNew?: boolean } | null = null
  if (isOwner) {
    try {
      const got = await briefingP!
      if (got.ok === false) throw got.err
      const loaded = got.v
      if (loaded) briefing = { b: loaded.briefing, weekday: loaded.weekday, yesterdayLabel: `Yesterday, ${shortWeekday(loaded.yesterday)} ${new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(loaded.yesterday + 'T12:00:00Z'))}` }
      // A club that has never had a booking is brand new: "yesterday was quiet" would read like a failure.
      if (briefing && briefing.b.bookings === 0) {
        const { data: ever } = await supabase.from('bookings').select('id, courts!inner(venue_slug)').eq('courts.venue_slug', venueSlug).lt('date', clock.date).limit(1)
        briefing.brandNew = (ever ?? []).length === 0
      }
    } catch (err) { console.error('Could not load the morning briefing card', err) }
  }

  // Owners can act on the overdue shares and on the biggest empty gap right here.
  let actions: TodayViewProps['actions'] = null
  if (isOwner) {
    const split = splitOverdueShares(mapUnpaidShares(unpaidRows), venueSlug, nowMs)
    const offersOn = await offersP!
    const hours = dayHours(week, clock.date)
    const gap = offersOn ? pickFillSlot(empty.slots, nowMs, tz) : null
    actions = {
      overdue: { lines: split.overdue.map(l => ({ id: l.id, playerName: l.playerName, organiserName: l.organiserName, courtName: l.courtName, date: l.date, startTime: l.startTime, amount: l.amount })), total: split.overdueTotal, notDueCount: split.notDueCount, notDueTotal: split.notDueTotal },
      offersOn,
      fill: gap && hours ? { gap, bounds: { from: hours.open, to: hours.close } } : null,
      autoOpen: searchParams?.act === 'fill' ? 'fill' : searchParams?.act === 'remind' ? 'remind' : null,
    }
  }

  const start = await startP
  const steps = start ? ownerSteps(venueSlug, start.facts) : []
  const gettingStarted = start && !start.hiddenByMe && !allDone(steps)
    ? { venueSlug, clubName: venues.find(v => v.slug === venueSlug)?.name ?? 'your club', owner: isOwner, steps, tips: deskTips(venueSlug) }
    : null

  const playerPath = searchParams?.player && PLAYER_PAGES[searchParams.player] ? searchParams.player : null
  return (
    <>
    {playerPath && <PlayerPageNotice path={playerPath} name={PLAYER_PAGES[playerPath]} />}
    <TodayView
      canSwitchView={modesFor((profile as any).role, splitOn()).length > 1}
      mode={mode}
      modes={modesFor((profile as any).role, splitOn())}
      venueSlug={venueSlug}
      venues={venues}
      greeting={greetingFor(clock.hour)}
      staffName={firstName}
      dateLabel={longDate(clock.date)}
      lastWeekLabel={shortWeekday(lastWeek)}
      currency={currencyForVenueSlug(venueSlug)}
      summary={summary}
      checkIn={checkIn}
      ballBoy={await ballBoyP}
      hire={await deskHires(createAdminClient(), venueSlug, clock.date).catch(() => null)}
      unpaid={{ count: unpaid.count, total: isOwner ? unpaid.total : null, oldestDays: unpaid.rows[0]?.ageDays ?? null, canRemind,
        lines: unpaid.rows.slice(0, 50).map(l => ({ id: l.id, playerName: l.playerName, organiserName: l.organiserName, courtName: l.courtName, date: l.date, startTime: l.startTime, ageDays: l.ageDays, amount: isOwner ? l.amount : null,
          ...((due) => ({ payBy: due === null ? null : dueLabel(due, venueSlug, nowMs), overdue: due !== null && due <= nowMs }))(shareDueMs(l, venueSlug)) })) }}
      openSeats={{ count: seats.length, soonest: soonestLabel }}
      emptyHoursToday={empty.days[0]?.empty ?? 0}
      closeToday={closeToday}
      notOpenYet={isOwner && venueSettings[venueSlug]?.isOpen === false}
      showMoney={isOwner}
      roleLabel={roleLabel((profile as any).role)}
      briefing={briefing}
      courtDay={courtDay}
      courtRevenue={courtRevenue}
      map={{ courts: mapCourts, bookings: mapBookings, takings: summary.revenue.today, bounds: hoursToday ? { from: hoursToday.open, to: hoursToday.close } : null, date: clock.date }}
      nowMinutes={clock.minutes}
      actions={actions}
      quiet={quietP ? await quietP : null}
      gettingStarted={gettingStarted}
    />
    </>
  )
}
