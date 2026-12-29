'use client'

import { venueClock } from '@/lib/today'
import Glyph from '@/components/ui/Glyph'
import PageTitle from '@/components/ui/PageTitle'
import { ask } from '@/components/ui/AskHost'
import { fmtClock, fmtClockRange, fmtHour } from '@/lib/clock'
import { useState, useEffect, Fragment } from 'react'
import { NumTile } from '@/components/ui/BoardBits'
import Sheet, { Choice, SheetLabel } from '@/components/ui/Sheet'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import { formatDate, formatDateCompact, formatDateWithYear, generateTimeSlots, getNextNDates, localDateStr } from '@/lib/utils'
import type { Court, Profile } from '@/types/database'
import { VENUES, COUNTRIES, getVenue } from '@/lib/venues'
import ClubPicker from '@/components/ui/ClubPicker'
import { currencyForRegion, formatPrice } from '@/lib/currency'

const currencyForVenueSlug = (venueSlug: string | null | undefined) =>
  currencyForRegion(venueSlug ? getVenue(venueSlug).region : undefined)
import XeroSettingsPanel from '@/components/admin/XeroSettingsPanel'
import SidePanelLayout, { PanelCard } from '@/components/ui/SidePanelLayout'
import ClubAnalytics from '@/components/admin/ClubAnalytics'
import MoneyDemand from '@/components/admin/MoneyDemand'
import type { OfferRow } from '@/lib/offers'
import MemberPlanDialog from '@/components/admin/MemberPlanDialog'
import { effectivePlans, planOf, tierLabel, type PlanRow } from '@/lib/plan-rules'
import RegularsSummaryCard from '@/components/admin/RegularsSummaryCard'
import { ADMIN_TABS, FRONT_DESK_TABS } from '@/lib/view-mode'
import { fromMinutes, toMinutes, weekBounds, type WeekHours } from '@/lib/venue-hours'
import { weekFor, type VenueSettingsMap } from '@/lib/venue-settings'
import type { UnpaidShareRow } from '@/lib/money-demand'
import type { WaitDemand } from '@/lib/waitlist-rules'
import FinancialReports from '@/components/admin/FinancialReports'
import type { RunningCosts } from '@/lib/running-costs'
import MoneyBubble, { moneyVars } from '@/components/ui/MoneyBubble'
import { weekMoney, type MoneyKind } from '@/lib/money-colours'
import { splitOverdueShares } from '@/lib/money-demand'
import type { ReportRow } from '@/lib/report-rules'
import { useClubNow, useMoveGame } from '@/components/admin/useMoveGame'
import DayPhone from '@/components/admin/DayPhone'
import { WeekHero, WeekTile, StillOpen, type OpenTime } from '@/components/admin/WeekFull'
import { weekCell, weekSummary, type WeekCell } from '@/lib/week-full'
import type { WaitingNow } from '@/lib/waitlist'
import { MAX_ACTIVE_PER_CLUB, MAX_WINDOW_MIN, MIN_LEAD_HOURS, MIN_WINDOW_MIN } from '@/lib/offer-rules'
import { BOARD_DOT, BOARD_LOOK, BoardKey, CourtHead, DayStrip, DaySummary, Dot, dayFull } from '@/components/admin/BoardParts'
import BoardFooterStrip from '@/components/admin/BoardFooterStrip'
import BookingRosterModal from '@/components/admin/BookingRosterModal'
import BookingsList from '@/components/admin/BookingsList'
import type { ClubAnalytics as ClubAnalyticsData, CourtPerformanceBooking, FinancialCreditTx } from '@/lib/analytics'


// A small blue tile for a court, like the court tile on a booking: COURT / 3. A court with a name
// that is not "Court N" keeps its name, in the same tile shape.
function CourtTile({ name, plain = false }: { name: string; plain?: boolean }) {
  const m = /^Court\s+(\d+)$/i.exec(name.trim())
  // The week grid has "Court" in its heading, so there the tile is just the number, big and centred.
  if (plain && m) return (
    <span data-testid="court-tile" className="inline-flex items-center justify-center text-white align-middle" style={{ width: 46, height: 46, borderRadius: 15, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)', fontSize: 22, fontWeight: 800, lineHeight: 1, boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 6px 14px rgba(11,30,74,0.35)' }}>{m[1]}</span>
  )
  return (
    <span className="inline-flex flex-col items-center justify-center text-white text-center align-middle" style={{ minWidth: 44, height: 36, padding: m ? 0 : '0 8px', borderRadius: 11, background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)' }}>
      {m ? (<><span style={{ fontSize: 8, letterSpacing: '0.1em', fontWeight: 700, lineHeight: 1 }}>COURT</span><span style={{ fontSize: 16, fontWeight: 800, lineHeight: 1 }}>{m[1]}</span></>) : <span style={{ fontSize: 11, fontWeight: 800 }}>{name}</span>}
    </span>
  )
}

// One dot per booking, in its colour on the Board.
function StatusDots({ colors, max = 14 }: { colors: string[]; max?: number }) {
  return (
    <div data-testid="board-dots" style={{ display: 'flex', flexWrap: 'wrap', gap: 3, lineHeight: 1 }}>
      {colors.slice(0, max).map((c, i) => <Dot key={i} color={c} size={8} />)}
    </div>
  )
}

type AdminBooking = {
  id: string
  date: string
  start_time: string
  end_time: string
  status: string
  price_nzd: number
  payment_method: string
  stripe_payment_id?: string | null
  notes: string | null
  profiles: { full_name: string | null; membership_tier: string } | null
  courts: { name: string; type: string; venue_slug?: string | null } | null
}

export type AdminTab = 'board' | 'analytics' | 'reports' | 'bookings' | 'members' | 'courts' | 'xero'

const TAB_TITLES: Record<string, [string, string]> = {
  board: ['Board', 'Every court, every hour'],
  bookings: ['Bookings', 'Upcoming, past and cancelled'],
  analytics: ['Analytics', 'How your courts are being used'],
  reports: ['Reports', 'Your takings, ready to download'],
  courts: ['Courts', 'What players can book, and what it costs'],
  members: ['Members', 'Everyone on a plan at your clubs'],
  xero: ['Xero', 'Every card payment goes into your books automatically'],
}

export default function AdminDashboard({
  bookings,
  members,
  courts,
  managedVenueSlug,
  managedCountry,
  analytics,
  canSeeMoney = true,
  courtPerfBookings,
  creditTransactions,
  reportBookings = [],
  publicBookingIds,
  unpaidShares = [],
  waitDemand = null,
  waitingNow = [],
  offers = null,
  plans = null,
  initialTab,
  initialVenue,
  initialPlan,
  venueSettings = {},
  runningCosts = null,
  staffName,
  todayStr,
  nowMin = 0,
}: {
  bookings: AdminBooking[]
  members: Profile[]
  courts: Court[]
  managedVenueSlug?: string | null
  managedCountry?: string | null
  analytics: ClubAnalyticsData | null
  // Owners see money and settings; front desk does not (see lib/view-mode.ts).
  canSeeMoney?: boolean
  courtPerfBookings: CourtPerformanceBooking[]
  creditTransactions: FinancialCreditTx[]
  // About 190 days of this owner's bookings with who and what, for the Reports tab (see lib/report-rules.ts).
  reportBookings?: any[]
  publicBookingIds: string[]
  unpaidShares?: UnpaidShareRow[]
  // Waitlist demand per club for owners; null when the waitlist isn't set up.
  waitDemand?: Record<string, WaitDemand> | null
  waitingNow?: WaitingNow
  offers?: OfferRow[] | null
  // Membership plans for the clubs this person covers; null before the club plans database change.
  plans?: PlanRow[] | null
  // Where to open (from the manager navigation and the Today screen's links).
  initialTab?: AdminTab
  initialVenue?: string
  // A membership plan to show on the Members tab (the plan tiles in Club settings link here).
  initialPlan?: string
  // Each club's opening hours (default 07:00-22:00 when a club hasn't set any).
  venueSettings?: VenueSettingsMap
  // Owners only: each club's running costs for the breakeven line on Reports. Null for front desk, or before the 042 database change.
  runningCosts?: Record<string, RunningCosts> | null
  staffName: string | null
  // "Today" as the server saw it. The first render uses this so the page matches the HTML the server sent; it is
  // then replaced by the viewer's own date (the server and a viewer in another time zone can be on different days).
  todayStr?: string
  /** The club's own time when the page was drawn, in minutes. */ nowMin?: number
}) {
  const router = useRouter()
  const [tab, setTabState] = useState<AdminTab>(initialTab ?? 'board')
  // Keep the address in step with the tab so the manager navigation can show
  // which one is open (history.replaceState is understood by the Next.js router).
  const allowedTabs: readonly AdminTab[] = canSeeMoney ? ADMIN_TABS : FRONT_DESK_TABS
  // The bottom bar on a phone links to /admin?tab=..., which changes the address but not this page's own
  // state, so the page now follows the address too. Without this the bar said Bookings while the page
  // still showed Analytics.
  const search = useSearchParams()
  const urlTab = search?.get('tab') ?? null
  const blockCourtParam = search?.get('block') ?? null
  useEffect(() => {
    if (urlTab && (allowedTabs as readonly string[]).includes(urlTab)) setTabState(urlTab as AdminTab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTab])
  // The phone's bottom bar changes the tab without a page load, and says so here.
  useEffect(() => {
    const on = (e: Event) => { const t = (e as CustomEvent).detail; if (typeof t === 'string' && (allowedTabs as readonly string[]).includes(t)) setTabState(t as AdminTab) }
    window.addEventListener('padelmate:tab', on)
    return () => window.removeEventListener('padelmate:tab', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // A link from Today's club map (Block the court) arrives with ?block=<court>: open that dialog ready to use.
  useEffect(() => {
    if (blockCourtParam && courts.some((c: any) => c.id === blockCourtParam)) {
      setShowBlock(true); setBlockForm(f => ({ ...f, courtId: blockCourtParam }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockCourtParam])
  const setTab = (t: AdminTab) => {
    if (!allowedTabs.includes(t)) return
    setTabState(t)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('tab', t)
      window.history.replaceState(null, '', url.toString())
      window.dispatchEvent(new CustomEvent('padelmate:tab', { detail: t }))
    }
  }
  const initialRegion = initialVenue ? getVenue(initialVenue).region : ''
  const [selectedVenueSlug, setSelectedVenueSlug] = useState<string>(initialVenue ?? '')
  const [selectedCountry, setSelectedCountry] = useState<string>(initialRegion ? COUNTRIES.find(c => c.regions.includes(initialRegion))?.name ?? '' : '')
  const [selectedCity, setSelectedCity] = useState<string>(initialRegion)
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month'>('day')
  const [boardDate, setBoardDate] = useState(todayStr ?? localDateStr())
  const [showBlock, setShowBlock] = useState(false)
  const [courtFilter, setCourtFilter] = useState<'all' | 'on' | 'off'>('all')
  // Upcoming, Past or Cancelled: one switch instead of the old "Show past bookings" tick box.
  const [bookingsView, setBookingsView] = useState<'upcoming' | 'past' | 'cancelled'>('upcoming')
  const [memberSearch, setMemberSearch] = useState('')
  const [memberTierFilter, setMemberTierFilter] = useState<'all' | string>(initialPlan ?? 'all')
  const [planFor, setPlanFor] = useState<{ id: string; name: string; tier: string; home: string } | null>(null)
  const [blockForm, setBlockForm] = useState({
    courtId: courts[0]?.id ?? '',
    date: getNextNDates(1)[0],
    time: '09:00',
    minutes: 60,
    notes: 'Maintenance',
  })
  const [editingCourt, setEditingCourt] = useState<Court | 'new' | null>(null)
  const [courtForm, setCourtForm] = useState({
    name: '',
    type: '',
    price_per_hour: '',
    price_per_hour_peak: '',
    is_active: true,
    is_indoor: true,
    description: '',
  })
  const [savingCourt, setSavingCourt] = useState(false)

  const [today, setToday] = useState(todayStr ?? localDateStr())
  useEffect(() => {
    // The club's own date (its time zone), not the browser's: a manager whose phone is on another time zone, or the
    // server drawing the page in UTC, would otherwise see yesterday until midday.
    const t = initialVenue ? venueClock(initialVenue, Date.now()).date : localDateStr()
    setToday(t)
    setBoardDate(d => (d === (todayStr ?? t) ? t : d))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Deliberately not filtered by isLive. A venue with court rows in this
  // deployment is real whatever the flag says, and it may carry real bookings
  // -- taking a venue off the booking flow must never take staff's view of
  // its existing bookings away with it. The Courts tab below is the one that
  // narrows to live venues, because that picker is about where to add courts
  // next rather than what already exists.
  const venuesWithCourts = VENUES.filter(v => courts.some((c: any) => c.venue_slug === v.slug))
  // Courts tab needs to offer every *live* venue, including one with no
  // courts yet -- that's exactly the "onboard a new club's first courts"
  // case this tab exists to support. lib/venues.ts also carries a long list
  // of not-yet-signed "coming soon" venues used for marketing/expansion
  // planning (isLive: false) -- those aren't real clubs in this deployment
  // and would just clutter an admin's venue picker with places they don't
  // run. Board/Bookings only make sense for a venue that already has courts
  // to show, so they stay scoped to that subset of the live ones.
  const liveVenues = VENUES.filter(v => v.isLive)
  // A country-scoped club owner (managed_country, no specific venue) can
  // add courts to any live venue in their own country -- including a
  // brand-new one with zero courts yet -- but should never see another
  // country's venues here at all, even ones with no courts to filter by.
  const selectableVenues = managedVenueSlug
    ? liveVenues.filter(v => v.slug === managedVenueSlug)
    : managedCountry
    ? liveVenues.filter(v => COUNTRIES.find(c => c.name === managedCountry)?.regions.includes(v.region))
    : liveVenues
  const courtTabVenues = selectableVenues

  // Country -> City -> Venue drill-down, scoped to whichever venue list the
  // current tab cares about. Each level only matters once it actually has
  // more than one option -- with a single live NZ venue today this
  // collapses to just the venue name, and grows into real navigation once
  // more cities/countries go live without any code changes needed.
  const venuesForTab = tab === 'courts' ? courtTabVenues : venuesWithCourts
  const availableCountries = COUNTRIES.filter(c => venuesForTab.some(v => c.regions.includes(v.region)))
  const defaultVenue = venuesForTab.find(v => v.slug === managedVenueSlug) ?? venuesForTab[0]
  const activeCountryName = selectedCountry && availableCountries.some(c => c.name === selectedCountry)
    ? selectedCountry
    : availableCountries.find(c => c.regions.includes(defaultVenue?.region ?? ''))?.name ?? availableCountries[0]?.name ?? ''
  const citiesInCountry = Array.from(new Set(
    venuesForTab
      .filter(v => availableCountries.find(c => c.name === activeCountryName)?.regions.includes(v.region))
      .map(v => v.region)
  ))
  const activeCityName = selectedCity && citiesInCountry.includes(selectedCity)
    ? selectedCity
    : (citiesInCountry.includes(defaultVenue?.region ?? '') ? defaultVenue?.region : citiesInCountry[0]) ?? ''
  const venuesInCity = venuesForTab.filter(v => v.region === activeCityName)
  const activeVenue = selectedVenueSlug && venuesInCity.some(v => v.slug === selectedVenueSlug)
    ? selectedVenueSlug
    : managedVenueSlug || venuesInCity[0]?.slug || ''

  const venueCourts = courts.filter((c: any) => c.venue_slug === activeVenue)
  const activeWeek = weekFor(venueSettings, activeVenue)
  // Times offered when blocking a court: the club's own hours, hour by hour.
  const blockBounds = weekBounds(activeWeek)
  const blockSlots = generateTimeSlots(blockBounds.firstHour, Math.min(blockBounds.lastHour, 24), 60)
  const venueCourtIds = new Set(venueCourts.map(c => c.id))

  const bookingsForVenue = bookings.filter((b: any) => venueCourtIds.has(b.court_id))

  // Null when there is nothing before to compare with.
  const pctChange = (curr: number, prev: number): number | null => {
    if (prev === 0) return curr > 0 ? null : 0
    return Math.round(((curr - prev) / prev) * 100)
  }

  // Upcoming is what is still to come: a game that finished this morning has moved to Past.
  const clubNow = useClubNow(activeVenue || null, nowMin)
  const isOver = (b: any) => b.date < today || (b.date === today && b.end_time > b.start_time && toMinutes(b.end_time) <= clubNow)
  const visibleBookings = bookingsForVenue
    .filter(b => bookingsView === 'cancelled' ? b.status === 'cancelled' : b.status !== 'cancelled' && (bookingsView === 'past') === isOver(b))
    // Upcoming runs oldest to newest; Past and Cancelled show the latest first, with each day still in time order.
    .sort((a, b) => (a.date === b.date ? a.start_time.localeCompare(b.start_time) : bookingsView === 'upcoming' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)))

  // Every venue in lib/venues.ts names its courts generically ("Court 1",
  // "Court 2"...), so leaving this unscoped mixes different venues' courts
  // together under the same display name in the leaderboard -- same
  // venueCourtIds scoping as bookingsForVenue above.
  const courtPerfForVenue = courtPerfBookings.filter(b => venueCourtIds.has(b.court_id))

  const upcomingBookings = bookingsForVenue
    .filter(b => b.status !== 'cancelled' && b.status !== 'blocked' && b.date >= today)
    .sort((a, b) => (a.date === b.date ? a.start_time.localeCompare(b.start_time) : a.date.localeCompare(b.date)))
    .slice(0, 8)
    .map(b => ({
      id: b.id,
      date: b.date,
      start_time: b.start_time,
      court_name: b.courts?.name ?? 'Court',
      member_name: b.profiles?.full_name ?? '—',
      price_nzd: b.price_nzd,
      venue_slug: b.courts?.venue_slug,
    }))

  // Today's Bookings Overview donut -- same category split as the Board
  // grid's own colour-coding (see BoardView's cellAppearance below), just
  // counted instead of rendered as cells.
  // The dates the board is actually showing. The summary strip and the
  // overview donut used to ignore this entirely: both were pinned to a window
  // measured from today, so paging the calendar to next month left every
  // figure underneath describing this week. What is summarised should be what
  // is on screen.
  const boardRange = (() => {
    const base = new Date(boardDate + 'T00:00:00')
    if (viewMode === 'day') {
      return { from: boardDate, to: boardDate, label: 'This day', spanDays: 1 }
    }
    if (viewMode === 'week') {
      const monday = new Date(base)
      monday.setDate(base.getDate() - ((base.getDay() + 6) % 7))
      const sunday = new Date(monday)
      sunday.setDate(monday.getDate() + 6)
      return { from: localDateStr(monday), to: localDateStr(sunday), label: 'This week', spanDays: 7 }
    }
    const first = new Date(base.getFullYear(), base.getMonth(), 1)
    const last = new Date(base.getFullYear(), base.getMonth() + 1, 0)
    return { from: localDateStr(first), to: localDateStr(last), label: 'This month', spanDays: last.getDate() }
  })()

  // The equally long stretch immediately before it, so the trend compares like
  // with like whatever the view.
  const prevRange = (() => {
    const from = new Date(boardRange.from + 'T00:00:00')
    const prevTo = new Date(from); prevTo.setDate(from.getDate() - 1)
    const prevFrom = new Date(prevTo); prevFrom.setDate(prevTo.getDate() - (boardRange.spanDays - 1))
    return { from: localDateStr(prevFrom), to: localDateStr(prevTo) }
  })()

  const publicBookingIdSet = new Set(publicBookingIds)
  // One count of the week's games everywhere on this page: every booking that holds a court, paid yet or not. Blocked time isn't a game.
  const inRange = (b: any, r: { from: string; to: string }) => b.date >= r.from && b.date <= r.to
  const thisWeekVenueBookings = bookingsForVenue.filter((b: any) => inRange(b, boardRange) && b.status !== 'cancelled' && b.status !== 'blocked')
  const prevWeekVenueBookings = bookingsForVenue.filter((b: any) => inRange(b, prevRange) && b.status !== 'cancelled' && b.status !== 'blocked')
  const thisWeekTrend = pctChange(thisWeekVenueBookings.length, prevWeekVenueBookings.length)

  const hourCounts = new Map<string, number>()
  for (const b of thisWeekVenueBookings) {
    const h = b.start_time.slice(0, 5)
    hourCounts.set(h, (hourCounts.get(h) ?? 0) + 1)
  }
  let peakTime: string | null = null
  let peakCount = 0
  hourCounts.forEach((c, h) => { if (c > peakCount) { peakCount = c; peakTime = h } })

  const courtCounts = new Map<string, number>()
  for (const b of thisWeekVenueBookings) {
    const cid = (b as any).court_id
    courtCounts.set(cid, (courtCounts.get(cid) ?? 0) + 1)
  }
  let mostPopularCourtId: string | null = null
  let mostPopularCourtCount = 0
  courtCounts.forEach((c, cid) => { if (c > mostPopularCourtCount) { mostPopularCourtCount = c; mostPopularCourtId = cid } })
  const mostPopularCourtName = mostPopularCourtId ? venueCourts.find(c => c.id === mostPopularCourtId)?.name ?? null : null

  const avgDurationMin = thisWeekVenueBookings.length > 0
    ? Math.round(thisWeekVenueBookings.reduce((s, b: any) => s + (b.duration_minutes ?? 60), 0) / thisWeekVenueBookings.length)
    : null
  const avgDurationLabel = avgDurationMin === null ? null
    : avgDurationMin >= 60 ? `${Math.floor(avgDurationMin / 60)}h${avgDurationMin % 60 ? ' ' + (avgDurationMin % 60) + 'm' : ''}`
    : `${avgDurationMin}m`

  // The Reports tab's rows: this club's bookings, in the club's own currency, with the member's plan named.
  const reportRows: ReportRow[] = reportBookings.filter((b: any) => venueCourtIds.has(b.court_id)).map((b: any) => ({
    id: b.id, date: b.date, start_time: b.start_time ?? '', status: b.status, amount: Number(b.price_nzd) || 0,
    payment_method: b.payment_method, stripe_payment_id: b.stripe_payment_id ?? null, created_at: b.created_at ?? null,
    court_name: b.courts?.name ?? 'Court', end_time: b.end_time ?? '', duration_minutes: b.duration_minutes ?? undefined, member_email: b.profiles?.email ?? null,
    member_id: b.user_id ?? null, member_name: b.profiles?.full_name ?? '—',
    plan: b.profiles?.membership_tier ? planOf(effectivePlans(plans, activeVenue), b.profiles.membership_tier).name : '',
  }))

  const memberTiers = Array.from(new Set(members.map(m => m.membership_tier))).sort()
  const memberSearchTerm = memberSearch.trim().toLowerCase()
  const visibleMembers = members.filter(m => {
    if (memberTierFilter !== 'all' && m.membership_tier !== memberTierFilter) return false
    if (!memberSearchTerm) return true
    const haystack = [
      (m as any).nickname, m.full_name, (m as any).member_number != null ? `#${(m as any).member_number}` : null,
    ].filter(Boolean).join(' ').toLowerCase()
    return haystack.includes(memberSearchTerm)
  })

  const cancelBooking = async (id: string): Promise<boolean> => {
    if (!(await ask({ label: 'Cancel booking', title: 'Cancel this booking?', body: 'If it was paid, the player is refunded in full, because the club is cancelling.', action: 'Cancel booking', keep: 'Keep it' }))) return false
    const res = await fetch('/api/admin/cancel-booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId: id }),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error ?? 'Could not cancel booking')
      return false
    }
    const currency = currencyForVenueSlug(bookings.find(b => b.id === id)?.courts?.venue_slug)
    // A staff cancel refunds everyone in full, so say how many cards were
    // credited -- the club is paying it out and should see the count.
    const othersRefunded = data.splitsRefunded > 0
      ? ` ${data.splitsRefunded} other ${data.splitsRefunded === 1 ? 'player' : 'players'} refunded in full.`
      : ''
    const message = data.refundFailed
      ? 'Booking cancelled, but the refund could not be processed automatically — check Stripe.'
      : !data.isPaid
      ? 'Booking cancelled.' + othersRefunded
      : data.creditsRefunded > 0
      ? 'Booking cancelled. 1 session credit refunded.' + othersRefunded
      : data.creditAmount > 0
      ? `Booking cancelled. ${formatPrice(data.creditAmount, currency)} credit added for the member.${othersRefunded}`
      : 'Booking cancelled. Full refund issued to the member\'s card.' + othersRefunded
    if (data.refundFailed) toast.error(message, { duration: 8000 })
    else toast.success(message)
    router.refresh()
    return true
  }

  const blockCourt = async () => {
    const court = courts.find(c => c.id === blockForm.courtId)
    if (!court) return
    const { createClient } = await import('@/lib/supabase-browser')
    const supabase = createClient()
    const user = await supabase.auth.getUser()
    const [sh, sm] = blockForm.time.split(':').map(Number)
    const endMin = Math.min(sh * 60 + sm + blockForm.minutes, 24 * 60 - 1)
    const { error } = await supabase.from('bookings').insert({
      user_id: user.data.user?.id,
      court_id: blockForm.courtId,
      date: blockForm.date,
      start_time: blockForm.time + ':00',
      end_time: `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}:00`,
      duration_minutes: endMin - (sh * 60 + sm),
      status: 'blocked',
      price_nzd: 0,
      payment_method: 'staff_block',
      notes: blockForm.notes || 'Blocked by staff',
    })
    if (error?.code === '23505' || error?.code === '23P01') {
      toast.error('Something is already booked on that court then. Pick another time or court.')
    } else if (error) {
      toast.error(error.message)
    } else {
      toast.success('Court blocked')
      setShowBlock(false)
      router.refresh()
    }
  }

  const openAddCourt = () => {
    setCourtForm({ name: '', type: 'Glass-backed', price_per_hour: '', price_per_hour_peak: '', is_active: true, is_indoor: true, description: '' })
    setEditingCourt('new')
  }

  const openEditCourt = (court: Court) => {
    setCourtForm({
      name: court.name,
      type: court.type,
      price_per_hour: String(court.price_per_hour),
      price_per_hour_peak: (court as any).price_per_hour_peak != null ? String((court as any).price_per_hour_peak) : '',
      is_active: court.is_active,
      is_indoor: court.is_indoor,
      description: (court as any).description ?? '',
    })
    setEditingCourt(court)
  }

  const saveCourt = async () => {
    if (!courtForm.name.trim() || !courtForm.type.trim() || !courtForm.price_per_hour) {
      toast.error('Name, type and price are required')
      return
    }
    setSavingCourt(true)
    const { createClient } = await import('@/lib/supabase-browser')
    const supabase = createClient()
    const payload = {
      name: courtForm.name.trim(),
      type: courtForm.type.trim(),
      price_per_hour: parseFloat(courtForm.price_per_hour),
      price_per_hour_peak: courtForm.price_per_hour_peak ? parseFloat(courtForm.price_per_hour_peak) : null,
      is_active: courtForm.is_active,
      is_indoor: courtForm.is_indoor,
      description: courtForm.description.trim() || null,
    }
    const { error } = editingCourt === 'new'
      ? await supabase.from('courts').insert({ ...payload, venue_slug: activeVenue })
      : await supabase.from('courts').update(payload).eq('id', (editingCourt as Court).id)
    setSavingCourt(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success(editingCourt === 'new' ? 'Court added' : 'Court updated')
    setEditingCourt(null)
    router.refresh()
  }

  const heroVenue = activeVenue ? getVenue(activeVenue) : null

  // Board and Bookings: the club's name under the title when there is only one, and Block a court at the end of the line.
  const daily = tab === 'board' || tab === 'bookings'
  const oneClub = managedVenueSlug ? getVenue(managedVenueSlug).name : venuesForTab.length > 1 ? null : venuesInCity[0]?.name ?? null

  return (
    <div className="flex gap-6">
      <div className="flex-1 min-w-0">
      {/* Every tab opens the same way: its title, then the club, then the page. The tabs are in the left menu. */}
      <div className={`flex items-start justify-between gap-3 ${daily ? 'mb-3.5' : 'mb-5'}`}>
        <PageTitle className="min-w-0" sub={daily ? oneClub ?? undefined : TAB_TITLES[tab]?.[1]}>{TAB_TITLES[tab]?.[0] ?? 'Dashboard'}</PageTitle>
        {daily && venueCourts.length > 0 && <button type="button" onClick={() => setShowBlock(true)} data-testid="block-a-court" className="btn-main btn-main-lime shrink-0 whitespace-nowrap" style={{ width: 'auto', minHeight: 44, padding: '0 16px', borderRadius: 14, fontSize: 14 }}><Glyph name="lock" /> Block a court</button>}
      </div>
      {/* No tab row on a phone: the bottom bar (and its More menu) opens every tab, so a second row only repeated it. md+ uses the sidebar. */}
      {/* Venue selector - shared across Board / Bookings / Courts */}
      {(daily && !managedVenueSlug && venuesForTab.length > 1) || ((tab === 'analytics' || tab === 'reports') && venuesWithCourts.length > 0) || (tab === 'courts' && courtTabVenues.length > 0) ? (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 min-h-[37px]">
          {managedVenueSlug ? (
            <div className="text-sm font-medium px-1" style={{ color: 'var(--text-primary)' }}>
              {(venuesWithCourts[0] ?? selectableVenues[0])?.name ?? managedVenueSlug} — {(venuesWithCourts[0] ?? selectableVenues[0])?.region ?? ''}
            </div>
          ) : (
            venuesForTab.length > 1 ? (
              <ClubPicker choices={venuesForTab.map(v => ({ slug: v.slug, name: v.name }))} current={activeVenue} className="w-full lg:w-auto"
                onPick={slug => { const v = getVenue(slug); setSelectedCountry(COUNTRIES.find(c => c.regions.includes(v.region))?.name ?? ''); setSelectedCity(v.region); setSelectedVenueSlug(slug) }} />
            ) : (
              <div className="text-sm font-medium px-1" style={{ color: 'var(--text-primary)' }}>
                {venuesInCity[0]?.name ?? ''}{venuesInCity[0]?.region ? ` — ${venuesInCity[0].region}` : ''}
              </div>
            )
          )}
        </div>
      ) : null}

{/* Members and Xero are not about one club's courts, but they open the same way as every other tab: a line saying whose they are. */}
      {tab === 'members' && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 min-h-[37px]">
          <div className="text-sm font-medium px-1" style={{ color: 'var(--text-primary)' }}>
            {managedVenueSlug ? `${getVenue(managedVenueSlug).name} — ${getVenue(managedVenueSlug).region}` : managedCountry ? `All ${managedCountry} clubs` : 'All clubs'}
          </div>
        </div>
      )}

{/* Board tab */}
      {tab === 'board' && (
        <div className="flex flex-col gap-4">
          <BoardView waiting={waitingNow.filter(w => w.slug === activeVenue)} venueSlug={activeVenue || null} liveOffers={offers ? offers.filter(o => o.venue_slug === activeVenue && o.status === 'active' && Date.parse(o.closes_at) > Date.now()).length : null} canSeeMoney={canSeeMoney} today={today} setupHref={canSeeMoney && activeVenue ? `/admin/setup?venue=${encodeURIComponent(activeVenue)}` : null} week={activeWeek} bookings={bookings} venueCourts={venueCourts} boardDate={boardDate} setBoardDate={setBoardDate} viewMode={viewMode} setViewMode={setViewMode} publicBookingIds={publicBookingIds} members={members} nowMin={nowMin} onCancel={cancelBooking} />
          {viewMode !== 'day' && <BoardFooterStrip rangeLabel={boardRange.label} trend={thisWeekTrend} peakTime={peakTime} mostPopularCourtName={mostPopularCourtName} avgDurationLabel={avgDurationLabel} />}
          {activeVenue && <RegularsSummaryCard venueSlug={activeVenue} bookings={bookingsForVenue as any} courtCount={venueCourts.length} />}
        </div>
      )}

      {tab === 'analytics' && canSeeMoney && activeVenue && (
        <ClubAnalytics
          rows={reportRows.map(r => ({ date: r.date, start_time: r.start_time, status: r.status, member_id: r.member_id, minutes: r.duration_minutes }))}
          members={members as any}
          courtCount={venueCourts.length}
          venueSlug={activeVenue}
          week={activeWeek}
          offersOn={offers !== null}
          todayStr={today}
          upcomingBookings={upcomingBookings}
        >
          <MoneyDemand venueSlug={activeVenue} week={activeWeek} courts={venueCourts} bookings={bookingsForVenue as any} unpaidShares={unpaidShares}
            waitDemand={waitDemand ? (waitDemand[activeVenue] ?? { total: 0, bookedAfter: 0, slots: [] }) : null}
            offers={offers ? offers.filter(o => o.venue_slug === activeVenue) : null} />
        </ClubAnalytics>
      )}

      {tab === 'reports' && (<>
        <FinancialReports rows={reportRows} creditTransactions={creditTransactions} todayStr={today} venueSlug={activeVenue} runningCosts={runningCosts} />
      </>)}

      {/* Bookings tab */}
      {tab === 'bookings' && (<>
        {canSeeMoney && (() => {
          // This week at a glance (owners only): what was taken, what went back, and what is overdue.
          const w = weekMoney(bookingsForVenue as any, today)
          const overdue = activeVenue ? splitOverdueShares(unpaidShares, activeVenue, Date.now()).overdueTotal : 0
          const cur = currencyForVenueSlug(activeVenue)
          const m = (n: number) => formatPrice(n, cur)
          // On a phone only what has something in it shows; the PC always shows all three.
          const cell = (label: string, id: string, kind: 'gain' | 'loss' | 'none', text: string, alwaysOnPhone = false) => (
            <div key={id} className={alwaysOnPhone || kind !== 'none' ? undefined : 'hidden md:block'}><div className="text-[11px] font-extrabold uppercase mb-1.5" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>{label}</div>
              <MoneyBubble kind={kind} size={15} testId={id}>{text}</MoneyBubble></div>
          )
          return (
            <div className="rounded-[20px] p-5 mb-4 flex flex-wrap gap-x-8 gap-y-3" data-testid="bookings-week" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              {cell('Taken this week', 'week-taken', w.taken > 0 ? 'gain' : 'none', w.taken > 0 ? `+${m(w.taken)}` : m(0), true)}
              {cell('Refunded this week', 'week-refunded', w.refunded > 0 ? 'loss' : 'none', w.refunded > 0 ? `\u2212${m(w.refunded)}` : m(0))}
              {cell('Overdue', 'week-overdue', overdue > 0 ? 'loss' : 'none', m(overdue))}
            </div>
          )
        })()}
        <BookingsList rows={visibleBookings as any} view={bookingsView} onView={setBookingsView} bookings={bookingsForVenue as any} courts={venueCourts} today={today} clubNow={clubNow} week={activeWeek} showMoney={canSeeMoney} currency={currencyForVenueSlug(activeVenue)}
          openPlay={publicBookingIds} onCancel={cancelBooking} onBoard={date => { setBoardDate(date); setViewMode('day'); setTab('board') }} />
      </>)}

      {/* Members tab */}
      {tab === 'members' && (
        <div>
          {memberTierFilter !== 'all' && (
            <div className="flex flex-wrap items-center gap-3 mb-4" data-testid="plan-filter-tag">
              {initialPlan && (managedVenueSlug ?? initialVenue) && (
                <Link href={`/admin/setup?venue=${encodeURIComponent((managedVenueSlug ?? initialVenue) as string)}`} className="text-[13px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>‹ Back to Club settings</Link>
              )}
              <span className="inline-flex items-center gap-2 rounded-full pl-4 pr-2 py-2 text-[13px] font-black" style={{ background: 'var(--brand-primary)', color: 'var(--brand-primary-on)' }}>
                Showing the {tierLabel(memberTierFilter)} plan · {visibleMembers.length} {visibleMembers.length === 1 ? 'member' : 'members'}
                <button type="button" onClick={() => setMemberTierFilter('all')} aria-label="Show everyone" className="w-[22px] h-[22px] rounded-full flex items-center justify-center text-[11px]" style={{ background: 'rgba(255,255,255,0.25)' }}>✕</button>
              </span>
              <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>Tap ✕ to see everyone</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <input type="text" className="input text-sm w-auto flex-1 min-w-[180px]" placeholder="Search by name or member #…"
              value={memberSearch} onChange={e => setMemberSearch(e.target.value)} />
            <select className="input text-sm w-auto" value={memberTierFilter} onChange={e => setMemberTierFilter(e.target.value)}>
              <option value="all">All memberships</option>
              {memberTiers.map(t => <option key={t} value={t}>{tierLabel(t)}</option>)}
            </select>
            <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>
              {visibleMembers.length} of {members.length}
            </span>
          </div>
          <div className="rounded-2xl overflow-x-auto scrollbar-thin"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['#','Name','Membership','Credits','Role','Joined'].map(h => (
                    <th key={h} className={`text-left px-4 py-3 text-xs font-medium ${h === '#' || h === 'Role' || h === 'Joined' ? 'hidden sm:table-cell' : ''}`}
                      style={{ color: 'var(--text-subtle)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleMembers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                      No members match your search.
                    </td>
                  </tr>
                ) : visibleMembers.map(m => (
                  <tr key={m.id} className="last:border-0 transition-colors"
                    style={{ borderBottom: '1px solid var(--border)' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-raised)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    <td className="px-4 py-3 text-xs hidden sm:table-cell" style={{ color: 'var(--text-subtle)' }}>
                      {(m as any).member_number != null ? `#${(m as any).member_number}` : '—'}
                    </td>
                    <td className="px-4 py-3 font-medium" style={{ color: 'var(--text-primary)' }}>
                      {(m as any).nickname ?? m.full_name ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge badge-member">{planOf(effectivePlans(plans, (m as any).home_venue_slug ?? null), m.membership_tier).name}</span>
                      {plans && canSeeMoney && (m as any).home_venue_slug && m.role === 'member' && (
                        <button type="button" onClick={() => setPlanFor({ id: m.id, name: (m as any).nickname ?? m.full_name ?? 'Member', tier: m.membership_tier, home: (m as any).home_venue_slug })}
                          className="ml-2 text-xs font-bold underline" style={{ color: 'var(--link-change)' }}>Change</button>
                      )}
                      {plans && canSeeMoney && !(m as any).home_venue_slug && m.role === 'member' && (
                        <span className="ml-2 text-xs" style={{ color: 'var(--text-subtle)' }}>no home club yet</span>
                      )}
                    </td>
                    <td className="px-4 py-3" style={{ color: 'var(--brand-primary-text)' }}>{m.credits ?? 0}</td>
                    <td className="px-4 py-3 capitalize hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>{m.role}</td>
                    <td className="px-4 py-3 text-xs hidden sm:table-cell" style={{ color: 'var(--text-subtle)' }}>
                      {(m as any).created_at ? formatDateWithYear((m as any).created_at) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {planFor && plans && (
        <MemberPlanDialog member={planFor} plans={effectivePlans(plans, planFor.home)} onClose={() => setPlanFor(null)} />
      )}

      {/* Courts tab */}
      {tab === 'courts' && (() => {
        // This week (Monday to Sunday) per court, in hours, from the club's confirmed bookings.
        const now = new Date(); const dow = (now.getDay() + 6) % 7
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow)
        const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        const weekFrom = iso(monday), weekTo = iso(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6))
        const hoursOf = (id: string) => Math.round(bookings.filter((b: any) => b.court_id === id && b.status === 'confirmed' && b.date >= weekFrom && b.date <= weekTo)
          .reduce((m: number, b: any) => m + (b.duration_minutes ?? 60), 0) / 6) / 10
        const shown = venueCourts.filter((c: any) => courtFilter === 'all' || (courtFilter === 'on' ? c.is_active : !c.is_active))
        const cur = currencyForVenueSlug(activeVenue)
        const tile = { background: 'var(--bg-raised)', border: '1px solid var(--border)' } as const
        return (<>
        <div className="flex flex-wrap items-end justify-end gap-3 mb-4">
          {venueCourts.length > 0 && (
            <button className="btn-main btn-main-lime shrink-0" style={{ width: 'auto', padding: '0 22px', borderRadius: 16 }} onClick={openAddCourt} data-testid="add-court">+ Add a court</button>
          )}
        </div>
        {venueCourts.length > 0 && (
          <div className="flex flex-wrap gap-2.5 mb-4">
            {([['all', 'All', venueCourts.length], ['on', 'Bookable', venueCourts.filter((c: any) => c.is_active).length], ['off', 'Hidden', venueCourts.filter((c: any) => !c.is_active).length]] as const).map(([k, t, n]) => (
              <button key={k} type="button" onClick={() => setCourtFilter(k)} aria-pressed={courtFilter === k} data-testid={`courts-show-${k}`}
                className="rounded-full px-4 py-2.5 text-[13px] font-extrabold"
                style={courtFilter === k ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } : { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                {t} <b className="ml-1" style={{ color: courtFilter === k ? 'var(--today-block-fg)' : 'var(--label-blue)' }}>{n}</b>
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {venueCourts.length === 0 ? (
            <div className="rounded-[20px] text-center py-12 px-5 text-sm lg:col-span-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>No courts yet for this club.</div>
              {canSeeMoney && activeVenue ? (
                <>
                  <p className="mt-1 text-xs">Club settings sets up your hours, courts and prices together, so players can start booking.</p>
                  <div className="mt-4 mx-auto max-w-xs">
                    <Link href={`/admin/setup?venue=${encodeURIComponent(activeVenue)}`} className="btn-main btn-main-lime" data-testid="courts-go-setup">Set up this club</Link>
                  </div>
                  <button type="button" className="mt-3 text-xs font-bold" style={{ color: 'var(--label-blue)' }} onClick={openAddCourt}>or add a single court here</button>
                </>
              ) : (
                <div className="mt-3 mx-auto max-w-xs"><button className="btn-main btn-main-lime" onClick={openAddCourt}>+ Add the first court</button></div>
              )}
            </div>
          ) : shown.map((c: any) => {
            const num = (String(c.name).match(/\d+/) ?? [])[0] ?? String(c.name).slice(0, 2).toUpperCase()
            const chips = [c.type ? String(c.type).charAt(0).toUpperCase() + String(c.type).slice(1) : null, c.is_indoor ? 'Indoor' : 'Outdoor', c.surface ?? null].filter(Boolean) as string[]
            return (
              <div key={c.id} className="rounded-[20px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }} data-testid="court-card">
                <div className="flex items-center gap-4">
                  <NumTile top="COURT" big={num} size={52} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[17px] font-black truncate" style={{ color: 'var(--text-primary)' }}>{c.name}</div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">{chips.map(t => <span key={t} className="rounded-full px-2.5 py-1 text-[12px] font-bold" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>{t}</span>)}</div>
                  </div>
                  <span className="text-[11px] font-black uppercase rounded-full px-2.5 py-1 shrink-0" style={{ letterSpacing: '0.08em', ...(c.is_active ? { background: 'rgba(34,176,108,.18)', color: '#22b06c' } : { background: 'var(--bg-raised)', color: 'var(--text-muted)' }) }} data-testid="court-state">{c.is_active ? 'Bookable' : 'Hidden'}</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 mt-4">
                  <div className="rounded-[14px] px-3 py-2.5" style={tile}><div className="text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Off-peak / hr</div><div className="text-[20px] font-black" style={{ color: 'var(--label-blue)' }}>{formatPrice(c.price_per_hour, cur)}</div></div>
                  <div className="rounded-[14px] px-3 py-2.5" style={tile}><div className="text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Peak / hr</div><div className="text-[20px] font-black" style={{ color: 'var(--label-blue)' }}>{c.price_per_hour_peak != null ? formatPrice(c.price_per_hour_peak, cur) : 'Same'}</div></div>
                  <div className="rounded-[14px] px-3 py-2.5" style={tile}><div className="text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>This week</div><div className="text-[20px] font-black" style={{ color: 'var(--text-primary)' }} data-testid="court-week-hours">{hoursOf(c.id)} h</div></div>
                </div>
                {c.description && <div className="text-xs mt-3" style={{ color: 'var(--text-subtle)' }}>{c.description}</div>}
                <div className="flex justify-between mt-3.5 text-[13px] font-extrabold">
                  <button type="button" onClick={() => openEditCourt(c)} style={{ color: 'var(--label-blue)' }} data-testid="edit-court">Edit court ›</button>
                  <button type="button" onClick={() => { setBlockForm(f => ({ ...f, courtId: c.id })); setShowBlock(true) }} style={{ color: 'var(--text-muted)' }} data-testid="court-block">Block time</button>
                </div>
              </div>
            )
          })}
        </div>
      </>) })()}

      {tab === 'xero' && (
        <SidePanelLayout anchor="[data-testid^=xero-]" panel={<>
          <PanelCard title="What goes into Xero">
            {['Paid bookings, lessons and split payments', 'Credit packs and memberships', 'Refunds, as money going out'].map(t => <p key={t} className="text-[13.5px] flex gap-2" style={{ color: 'var(--text-primary)' }}><span style={{ color: '#34D399', fontWeight: 800 }}>✓</span>{t}</p>)}
            <p className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Each one with the player&apos;s name and the club, for {managedVenueSlug ? getVenue(managedVenueSlug).name : managedCountry ? `all your ${managedCountry} clubs` : 'all your clubs'}.</p>
          </PanelCard>
        </>}>
          <XeroSettingsPanel />
        </SidePanelLayout>
      )}

      {/* Block a court */}
      {showBlock && (() => {
        const today = getNextNDates(2)
        const court = venueCourts.find(c => c.id === blockForm.courtId) ?? null
        const endMin = (() => { const [h, m] = blockForm.time.split(':').map(Number); return h * 60 + m + blockForm.minutes })()
        const fmtEnd = fmtClock(`${String(Math.floor(endMin / 60) % 24).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`)
        // "9–10 am", "11 am–1:30 pm": short enough for the button on a phone.
        const short = (t: string) => t.replace(':00', '')
        const [fromT, toT] = [short(fmtClock(blockForm.time)), short(fmtEnd)]
        const range = fromT.slice(-2) === toT.slice(-2) ? `${fromT.slice(0, -3)}–${toT}` : `${fromT}–${toT}`
        const allDay = blockForm.minutes === (blockBounds.lastHour - blockBounds.firstHour) * 60 && blockForm.time === blockSlots[0]
        return (
          <Sheet label="Block a court" title="Close a court for a while" onClose={() => setShowBlock(false)} testId="block-sheet"
            action={court ? `Block ${court.name} · ${allDay ? 'all day' : range}` : 'Pick a court'} onAction={blockCourt} why={!court && 'Pick a court first'}>
            <SheetLabel>Court</SheetLabel>
            <div className="flex flex-wrap gap-2.5">
              {venueCourts.map(c => {
                const on = c.id === blockForm.courtId, num = (String(c.name).match(/\d+/) ?? [])[0] ?? String(c.name).slice(0, 2)
                return (
                  <button key={c.id} type="button" onClick={() => setBlockForm(f => ({ ...f, courtId: c.id }))} aria-pressed={on} aria-label={c.name} data-testid="block-court"
                    className="inline-flex flex-col items-center justify-center font-black rounded-[16px]"
                    style={{ width: 54, height: 54, ...(on ? { background: '#fff', color: '#0f151c', boxShadow: '0 4px 14px rgba(0,0,0,.25)' } : { background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#fff' }) }}>
                    <span className="text-[8.5px]" style={{ letterSpacing: '0.1em', color: on ? '#2f6fd6' : '#cfe0ff' }}>COURT</span>
                    <span className="text-[22px] leading-none">{num}</span>
                  </button>
                )
              })}
            </div>
            <SheetLabel>When</SheetLabel>
            <div className="flex flex-wrap gap-2">
              <Choice on={blockForm.date === today[0]} onClick={() => setBlockForm(f => ({ ...f, date: today[0] }))} testId="block-today">Today</Choice>
              <Choice on={blockForm.date === today[1]} onClick={() => setBlockForm(f => ({ ...f, date: today[1] }))} testId="block-tomorrow">Tomorrow</Choice>
              <label className="rounded-full px-4 min-h-[40px] inline-flex items-center gap-2 text-[13.5px] font-extrabold"
                style={!today.includes(blockForm.date) ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' } : { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                Pick a day
                <input type="date" value={blockForm.date} onChange={e => e.target.value && setBlockForm(f => ({ ...f, date: e.target.value }))} className="bg-transparent border-0 outline-none text-[13px]" style={{ color: 'inherit' }} data-testid="block-date" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2 mt-2.5">
              {blockSlots.map(t => <Choice key={t} on={blockForm.time === t} onClick={() => setBlockForm(f => ({ ...f, time: t }))} testId="block-time">{fmtClock(t)}</Choice>)}
            </div>
            <SheetLabel>How long</SheetLabel>
            <div className="flex flex-wrap gap-2">
              {([[30, '30 min'], [60, '1 h'], [120, '2 h']] as const).map(([m, t]) => <Choice key={m} on={!allDay && blockForm.minutes === m} onClick={() => setBlockForm(f => ({ ...f, minutes: m }))} testId={`block-len-${m}`}>{t}</Choice>)}
              <Choice on={allDay} onClick={() => setBlockForm(f => ({ ...f, time: blockSlots[0], minutes: (blockBounds.lastHour - blockBounds.firstHour) * 60 }))} testId="block-len-day">All day</Choice>
            </div>
            <SheetLabel hint='(players see "Unavailable")'>Why</SheetLabel>
            <div className="flex flex-wrap gap-2">
              {['Maintenance', 'Coaching', 'Private event'].map(r => <Choice key={r} on={blockForm.notes === r} onClick={() => setBlockForm(f => ({ ...f, notes: r }))} testId="block-why">{r}</Choice>)}
              <Choice on={!['Maintenance', 'Coaching', 'Private event'].includes(blockForm.notes)} onClick={() => setBlockForm(f => ({ ...f, notes: '' }))} testId="block-why-other">Other</Choice>
            </div>
            {!['Maintenance', 'Coaching', 'Private event'].includes(blockForm.notes) && (
              <input type="text" className="input mt-2.5" placeholder="Say why (optional)" value={blockForm.notes} onChange={e => setBlockForm(f => ({ ...f, notes: e.target.value }))} data-testid="block-why-text" />
            )}
          </Sheet>
        )
      })()}

      {/* Add or edit a court */}
      {editingCourt && (
        <Sheet label={editingCourt === 'new' ? 'Add a court' : 'Edit court'} title={editingCourt === 'new' ? 'A new court players can book' : courtForm.name || 'Court'}
          onClose={() => setEditingCourt(null)} onAction={saveCourt} busy={savingCourt} why={!courtForm.name.trim() ? 'Give the court a name' : !courtForm.type.trim() ? 'Choose the court type' : !courtForm.price_per_hour && 'Set a price per hour'}
          action={editingCourt === 'new' ? `Add ${courtForm.name.trim() || 'court'}` : 'Save changes'} testId="court-sheet">
          <SheetLabel>Name</SheetLabel>
          <input type="text" className="input" placeholder="Court 5" value={courtForm.name} onChange={e => setCourtForm(f => ({ ...f, name: e.target.value }))} data-testid="court-name" />
          <SheetLabel>Kind of court</SheetLabel>
          <div className="flex flex-wrap gap-2">
            {['Glass-backed', 'Open-sided', 'Doubles', 'Singles'].map(t => <Choice key={t} on={courtForm.type === t} onClick={() => setCourtForm(f => ({ ...f, type: t }))}>{t}</Choice>)}
            <Choice on={courtForm.is_indoor} onClick={() => setCourtForm(f => ({ ...f, is_indoor: true }))} testId="court-indoor">Indoor</Choice>
            <Choice on={!courtForm.is_indoor} onClick={() => setCourtForm(f => ({ ...f, is_indoor: false }))} testId="court-outdoor">Outdoor</Choice>
          </div>
          <SheetLabel>Price an hour</SheetLabel>
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>Off-peak</span>
              <input type="number" step="0.01" min="0" className="input mt-1" placeholder="70.00" value={courtForm.price_per_hour} onChange={e => setCourtForm(f => ({ ...f, price_per_hour: e.target.value }))} data-testid="court-price" /></label>
            <label className="block"><span className="text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>Peak (optional)</span>
              <input type="number" step="0.01" min="0" className="input mt-1" placeholder="80.00" value={courtForm.price_per_hour_peak} onChange={e => setCourtForm(f => ({ ...f, price_per_hour_peak: e.target.value }))} data-testid="court-peak" /></label>
          </div>
          <SheetLabel hint="(optional)">Description</SheetLabel>
          <input type="text" className="input" placeholder="Premium indoor glass court" value={courtForm.description} onChange={e => setCourtForm(f => ({ ...f, description: e.target.value }))} />
          <SheetLabel>Can players book it?</SheetLabel>
          <div className="flex flex-wrap gap-2">
            <Choice on={courtForm.is_active} onClick={() => setCourtForm(f => ({ ...f, is_active: true }))} testId="court-bookable">Bookable</Choice>
            <Choice on={!courtForm.is_active} onClick={() => setCourtForm(f => ({ ...f, is_active: false }))} testId="court-hidden">Hidden</Choice>
          </div>
        </Sheet>
      )}
      </div>
    </div>
  )
}


function BoardView({
  week, bookings, venueCourts, viewMode, setViewMode, boardDate, setBoardDate, publicBookingIds, members, today, setupHref = null, canSeeMoney = false, waiting = [], venueSlug = null, liveOffers = null, nowMin: startMin = 0, onCancel,
}: {
  nowMin?: number
  onCancel: (id: string) => Promise<boolean>
  waiting?: WaitingNow
  venueSlug?: string | null
  liveOffers?: number | null // offers running now; null when offers aren't available
  canSeeMoney?: boolean
  week: WeekHours
  bookings: any[]
  venueCourts: Court[]
  viewMode: 'day' | 'week' | 'month'
  setViewMode: (m: 'day' | 'week' | 'month') => void
  boardDate: string
  setBoardDate: (d: string) => void
  publicBookingIds: string[]
  members: Profile[]
  today: string
  // Where an owner finishes setting the club up (null for front desk).
  setupHref?: string | null
}) {
  const [dayDetail, setDayDetail] = useState<string | null>(null)
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOverDate, setDragOverDate] = useState<string | null>(null)
  const [dragOverCell, setDragOverCell] = useState<string | null>(null)
  // The hour it is now, for the lime marker on today's grid. Set in the browser only, so the server and the page agree on first paint.
  const [nowHour, setNowHour] = useState<number | null>(null)
  const [nowMin, setNowMin] = useState(0)
  useEffect(() => { const tick = () => { const d = new Date(); setNowHour(d.getHours()); setNowMin(d.getMinutes()) }; tick(); const t = setInterval(tick, 60000); return () => clearInterval(t) }, [])
  const [rosterBooking, setRosterBooking] = useState<{ id: string; title: string; subtitle: string } | null>(null)
  // The club's own clock, read in the browser only, so today's open time is what is left of today.
  const clubNow = useClubNow(venueSlug, startMin)
  const publicBookingIdSet = new Set(publicBookingIds)
  const venueCurrency = currencyForVenueSlug(venueCourts[0]?.venue_slug)

  // A single place to decide how a booking cell looks: a staff-blocked slot
  // reads as unavailable rather than a real booking (and its "booker" is
  // actually whichever staff member blocked it, not a real customer, so a
  // name there is more confusing than useful); a public find-a-game match
  // gets its own colour so staff can spot an open-to-anyone slot at a
  // glance, distinct from an ordinary private booking.
  // A week of someone's weekly regular is marked on the Board.
  const regularMark = (b: any) => (b.regular_id ? '↻ ' : '')
  const cellAppearance = (b: any): { background: string; color: string; label: string } => {
    if (b.status === 'blocked') {
      return { background: BOARD_LOOK.blocked, color: '#ffffff', label: 'Blocked' }
    }
    if (publicBookingIdSet.has(b.id)) {
      return { background: BOARD_LOOK.open, color: '#ffffff', label: regularMark(b) + (b.profiles?.full_name?.split(' ')[0] ?? 'Open play') }
    }
    return { background: BOARD_LOOK.booked, color: '#ffffff', label: regularMark(b) + (b.profiles?.full_name?.split(' ')[0] ?? '—') }
  }

  // The same colours on every view (see BOARD_LOOK); a game that isn't paid also has an orange dot.
  const boardKind = (b: any): MoneyKind => b.status === 'blocked' ? 'loss' : publicBookingIdSet.has(b.id) ? 'gain' : 'wait'
  const boardDot = (b: any) => b.status === 'blocked' ? BOARD_DOT.blocked : b.status === 'pending' ? BOARD_DOT.owe : publicBookingIdSet.has(b.id) ? BOARD_DOT.open : BOARD_DOT.booked

  const move = useMoveGame({ bookings, courts: venueCourts, today, clubNow, week, onMoved: to => { if (viewMode === 'day') setBoardDate(to.date) } })
  const { moving, moveBooking } = move
  const startMove = (id: string) => move.canMove(id) ? () => { move.start(id); setRosterBooking(null) } : undefined

  // Was a local reimplementation of formatDate, character for character.
  const dayLabel = formatDate

  // The arrows step by whatever the board is showing: a day, a week or a month.
  const shiftDate = (dir: 1 | -1) => {
    const base = new Date(boardDate + 'T00:00:00')
    if (viewMode === 'month') setBoardDate(localDateStr(new Date(base.getFullYear(), base.getMonth() + dir, 1)))
    else { base.setDate(base.getDate() + dir * (viewMode === 'day' ? 1 : 7)); setBoardDate(localDateStr(base)) }
  }
  const unitName = viewMode === 'day' ? 'day' : viewMode === 'week' ? 'week' : 'month'

  const getWeekDates = () => {
    const base = new Date(boardDate + 'T00:00:00')
    const day = base.getDay()
    const monday = new Date(base)
    monday.setDate(base.getDate() - ((day + 6) % 7))
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday)
      d.setDate(monday.getDate() + i)
      return localDateStr(d)
    })
  }

  // Rows run from the club's earliest opening to its latest closing (07:00 to
  // 22:00 until it sets hours), stretched to include any booking that falls
  // outside them so nothing ever disappears off the grid.
  const { firstHour, lastHour } = weekBounds(week)
  let rowFrom = firstHour, rowTo = lastHour
  for (const b of bookings) {
    if (b.status === 'cancelled' || !venueCourts.some((c: any) => c.id === b.court_id)) continue
    rowFrom = Math.min(rowFrom, parseInt(b.start_time.slice(0, 2), 10))
    rowTo = Math.max(rowTo, Math.ceil((parseInt(b.end_time.slice(0, 2), 10) * 60 + parseInt(b.end_time.slice(3, 5), 10)) / 60))
  }
  const TIME_ROWS = Array.from({ length: Math.max(1, Math.min(rowTo, 24) - rowFrom) }, (_, i) => String(rowFrom + i).padStart(2, '0') + ':00')
  const weekDates = getWeekDates()
  const courtColors = ['var(--brand-primary)', '#8B5CF6', '#F59E0B', '#EC4899', '#06B6D4', '#10B981']
  const colorMap: Record<string, string> = {}
  venueCourts.forEach((court: any, i: number) => { colorMap[court.id] = courtColors[i % courtColors.length] })

  // Every Day and Week cell is this tall whether or not it holds a booking,
  // matching the Month view's boxes. Fixing it also keeps a court row from
  // growing just because one of its slots filled up, which would shift every
  // row below it as you page through dates.
  const MONTH_CELL_HEIGHT = 76
  // Day view runs the other way round: courts across, hours down, the whole day on one screen. An hour is HOUR_PX tall
  // whatever is booked, and a booking is exactly as long as it lasts. A drop lands on the half hour.
  const HOUR_PX = 40
  const HEAD_PX = 52
  // The day timeline's now line: header height plus the minutes since the first hour shown.
  const dayNowTop = viewMode === 'day' && boardDate === today && nowHour != null && nowHour >= rowFrom && nowHour < rowFrom + TIME_ROWS.length
    ? HEAD_PX + (((nowHour * 60 + nowMin) - rowFrom * 60) / 60) * HOUR_PX : null

  const shortDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })
  // The Week view: how full each court is on each day, and the week as a whole.
  const cells = viewMode !== 'month' ? new Map(weekDates.flatMap(d => venueCourts.map((c: any) => [`${c.id}|${d}`, weekCell(bookings, week, { courtId: c.id, date: d, today, nowMin: clubNow })] as const))) : new Map<string, WeekCell>()
  const cellAt = (court: string, d: string) => cells.get(`${court}|${d}`)!
  const dayCells = (d: string) => venueCourts.map((c: any) => cellAt(c.id, d))
  const weekSum = weekSummary(Array.from(cells.values()), { first: weekDates[0], last: weekDates[6], today })
  const weekWaiting = new Set(waiting.filter(w => w.date >= weekDates[0] && w.date <= weekDates[6] && w.date >= today).map(w => w.who)).size
  const openTimes: OpenTime[] = weekSum.tight ? weekDates.flatMap(d => venueCourts.map((c: any) => ({ date: d, day: formatDateCompact(d), court: c.name as string, gaps: cellAt(c.id, d).gaps })).filter(t => t.gaps.length > 0)) : []
  // What can be offered: an hour or longer, up to four hours, far enough ahead, each time once, and only as many as the club may run at once.
  const offerSlots = openTimes.flatMap(t => t.gaps.map(g => ({ date: t.date, from: g.from, to: Math.min(g.to, g.from + MAX_WINDOW_MIN) })))
    .filter(g => g.to - g.from >= MIN_WINDOW_MIN && (g.date > today || g.from - clubNow >= MIN_LEAD_HOURS * 60)).map(g => ({ date: g.date, from: fromMinutes(g.from), to: fromMinutes(g.to) }))
    .filter((g, k, all) => all.findIndex(x => x.date === g.date && x.from === g.from && x.to === g.to) === k).slice(0, Math.max(0, MAX_ACTIVE_PER_CLUB - (liveOffers ?? 0)))
  const atNow = viewMode === 'day' ? boardDate === today : viewMode === 'week' ? weekDates.includes(today) : boardDate.slice(0, 7) === today.slice(0, 7)
  const nowLabel = viewMode === 'day' ? 'Today' : viewMode === 'week' ? 'This week' : 'This month'
  const title = viewMode === 'month'
    ? new Date(boardDate + 'T00:00:00').toLocaleDateString('en-NZ', { month: 'long', year: 'numeric' })
    : viewMode === 'week'
    ? dayLabel(weekDates[0]) + ' – ' + dayLabel(weekDates[6])
    : dayLabel(boardDate)

  const dayGames = bookings.filter((b: any) => b.date === boardDate && b.status !== 'cancelled' && b.status !== 'blocked' && venueCourts.some((c: any) => c.id === b.court_id)).length

  // What the day on screen has brought in, for the investor's line beside the days.
  const daySum = (paid: boolean) => bookings.filter((b: any) => b.date === boardDate && venueCourts.some((c: any) => c.id === b.court_id) && (paid ? b.status === 'confirmed' || b.status === 'completed' : b.status === 'pending')).reduce((t: number, b: any) => t + (b.price_nzd || 0), 0)
  const dayMoney = `${formatPrice(daySum(true), venueCurrency)} paid${daySum(false) > 0 ? `, ${formatPrice(daySum(false), venueCurrency)} to pay` : ''}`
  const arrow = { background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
  return (
    <div className="flex flex-col gap-3">
      {/* Day, Week or Month, then the date with an arrow either side of it (they step by whatever is on screen) and a way
          back to now. On a phone the switch comes first, on a computer it sits at the end of the same line. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5">
        <div className="flex gap-1 rounded-[14px] p-1 w-full sm:w-auto sm:order-last" style={{ background: 'var(--bg-raised)' }}>
          {(['day', 'week', 'month'] as const).map(m => (
            <button key={m} type="button" aria-pressed={viewMode === m} onClick={() => setViewMode(m)} data-on={viewMode === m ? 'true' : undefined}
              className="bd-seg flex-1 sm:flex-none px-4 rounded-[11px] text-[13.5px] font-bold capitalize" style={{ minHeight: 38, ...(viewMode === m ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } : { background: 'transparent', color: 'var(--text-muted)' }) }}>
              {m}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto" data-testid="board-date-control">
          <button type="button" onClick={() => shiftDate(-1)} data-testid="board-prev" aria-label={`Previous ${unitName}`} className="w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 text-lg" style={arrow}>‹</button>
          <span className="flex-1 sm:flex-none min-w-0 text-center px-1 text-[15px] sm:text-base leading-tight">
            <span className="font-extrabold" data-testid="board-title" style={{ color: 'var(--text-primary)' }}>{viewMode === 'week' ? (<><span className="sm:hidden">{shortDay(weekDates[0])} – {shortDay(weekDates[6])}</span><span className="hidden sm:inline">{title}</span></>) : title}</span>
            {viewMode === 'day' && <span className="md:hidden text-[13px] font-semibold whitespace-nowrap" data-testid="day-count" style={{ color: 'var(--text-muted)' }}> · {dayGames} {dayGames === 1 ? 'game' : 'games'}</span>}
          </span>
          <button type="button" onClick={() => shiftDate(1)} data-testid="board-next" aria-label={`Next ${unitName}`} className="w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 text-lg" style={arrow}>›</button>
          {!atNow && <button type="button" onClick={() => setBoardDate(today)} data-testid="board-today" className="text-[13px] font-extrabold rounded-[12px] px-3 h-10 shrink-0 whitespace-nowrap" style={{ ...arrow, color: 'var(--label-blue)' }}>{nowLabel}</button>}
        </div>
      </div>

      {viewMode === 'day' && venueCourts.length > 0 && (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(230px,280px)]">
          <DayStrip days={weekDates} picked={boardDate} today={today} full={d => dayFull(dayCells(d))} onPick={setBoardDate} />
          <DaySummary cells={dayCells(boardDate)} games={dayGames} over={boardDate < today} money={canSeeMoney ? dayMoney : undefined} />
        </div>
      )}

      {/* The panel used to float over the dashboard, which is why it
          clashed with whatever was underneath. Docked here instead: the
          board and the panel are siblings in a row, so the grid narrows to
          make room and nothing is covered. On a phone there is no room to
          dock, so it stays a sheet (rendered below this row). */}
      <div className="flex items-start gap-4">
        <div className="flex-1 min-w-0">
        {venueCourts.length === 0 ? (
          <div className="rounded-xl text-center py-12 text-sm" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
            No courts yet for this venue.{' '}
            {setupHref
              ? <Link href={setupHref} className="font-bold underline" style={{ color: 'var(--brand-primary-text)' }}>Set up your club</Link>
              : 'Ask the club investor to finish setting up the club.'}
          </div>
        ) : viewMode === 'month' ? (
          <div>
            <div className="bd-mgrid" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => (
                <div key={d} className="bd-mhead" style={{ padding: '6px 4px', textAlign: 'center', fontSize: 11, color: 'var(--text-primary)', fontWeight: 700, letterSpacing: 0.3, background: 'var(--bg-raised)', borderBottom: '1px solid var(--border)' }}>{d}</div>
              ))}
              {(() => {
                const base = new Date(boardDate + 'T00:00:00')
                const year = base.getFullYear()
                const month = base.getMonth()
                const firstDay = (new Date(year, month, 1).getDay() + 6) % 7 // Monday first, like every other week in the app
                const daysInMonth = new Date(year, month + 1, 0).getDate()
                const cells: { date: string; otherMonth: boolean }[] = []
                for (let i = 0; i < firstDay; i++) {
                  const d = new Date(year, month, -firstDay + i + 1)
                  cells.push({ date: localDateStr(d), otherMonth: true })
                }
                for (let i = 1; i <= daysInMonth; i++) {
                  cells.push({ date: localDateStr(new Date(year, month, i)), otherMonth: false })
                }
                const remaining = 7 - (cells.length % 7)
                if (remaining < 7) for (let i = 1; i <= remaining; i++) cells.push({ date: localDateStr(new Date(year, month + 1, i)), otherMonth: true })
                return cells.map(({ date, otherMonth }, idx) => {
                  const dayBookings = bookings.filter((b: any) => b.date === date && venueCourts.some((c: any) => c.id === b.court_id) && b.status !== 'cancelled')
                  const isToday = date === today
                  const dayNum = parseInt(date.slice(8, 10))
                  const show = dayBookings.slice(0, 2)
                  const extra = dayBookings.length - 2
                  // A busy day (more than two) is summarised on the web: a count, a dot per booking, the first and last time, and a way into that day.
                  const busy = dayBookings.length > 2
                  const startTimes = dayBookings.map((b: any) => b.start_time as string).sort()
                  const isPast = date < today
                  const isDragOver = dragOverDate === date && !isPast
                  return (
                    <div key={idx} className="bd-mcell" data-today={isToday ? 'true' : undefined} data-over={isDragOver ? 'true' : undefined} onClick={() => dayBookings.length > 0 && setDayDetail(date)}
                      onDragOver={e => { if (!isPast) { e.preventDefault(); setDragOverDate(date) } }}
                      onDragLeave={() => setDragOverDate(prev => (prev === date ? null : prev))}
                      onDrop={e => {
                        e.preventDefault()
                        setDragOverDate(null)
                        const id = e.dataTransfer.getData('text/booking-id') || draggedId
                        setDraggedId(null)
                        if (!id || isPast) return
                        const dragged = bookings.find((b: any) => b.id === id)
                        if (dragged && dragged.date === date) return // dropped back on its own day, nothing to do
                        moveBooking(id, { newDate: date })
                      }}
                      style={{ borderRight: (idx + 1) % 7 === 0 ? 'none' : '1px solid var(--border)', borderBottom: '1px solid var(--border)', minHeight: 76, padding: 4, background: isDragOver ? 'var(--brand-primary-muted)' : 'var(--bg-surface)', boxShadow: isDragOver ? 'inset 0 0 0 2px var(--brand-primary)' : 'none', opacity: otherMonth ? 0.4 : 1, cursor: dayBookings.length > 0 ? 'pointer' : 'default', transition: 'background 0.1s' }}>
                      <div style={{ marginBottom: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}><span className={isToday ? 'bd-todaynum' : undefined} data-testid={isToday ? 'month-today' : undefined} style={{ display: 'inline-block', fontSize: 12, fontWeight: isToday ? 800 : 600, color: isToday ? '#ffffff' : 'var(--text-primary)', background: isToday ? 'var(--brand-primary)' : 'transparent', borderRadius: 99, padding: isToday ? '1px 7px' : 0 }}>{dayNum}</span>{busy && <span data-testid="month-busy-count" className="hidden md:inline-block money-bubble" style={{ ...moneyVars('wait'), whiteSpace: 'nowrap', fontSize: 10.5, fontWeight: 800, padding: '2px 9px', borderRadius: 99 }}>{dayBookings.filter((b: any) => b.status !== 'blocked').length} games</span>}</div>
                      {/* A phone's square is too small for names and times: how many games, and a dot if one isn't paid. */}
                      {dayBookings.length > 0 && (() => { const n = dayBookings.filter((b: any) => b.status !== 'blocked').length; return (
                        <div className="md:hidden text-center mt-1.5" data-testid="month-count">
                          <span className="block text-[17px] font-black leading-none" style={{ color: isPast ? 'var(--text-subtle)' : 'var(--label-blue)' }}>{n || '–'}</span>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold mt-1" style={{ color: 'var(--text-muted)' }}>{!isPast && dayBookings.some((b: any) => b.status === 'pending') && <Dot color={BOARD_DOT.owe} size={6} />}{n === 0 ? 'blocked' : n === 1 ? 'game' : 'games'}</span>
                        </div>
                      ) })()}
                      <div className={busy ? 'hidden' : 'hidden md:block'}>
                      {show.map((b: any) => {
                        const color = cellAppearance(b).background
                        return (
                          <div key={b.id} className="bd-chip"
                            draggable={!isPast && !moving}
                            onDragStart={e => {
                              e.stopPropagation()
                              e.dataTransfer.setData('text/booking-id', b.id)
                              e.dataTransfer.effectAllowed = 'move'
                              setDraggedId(b.id)
                            }}
                            onDragEnd={() => { setDraggedId(null); setDragOverDate(null) }}
                            title={!isPast ? 'Drag to another day to reschedule' : undefined}
                            style={{ ...moneyVars(boardKind(b)), fontSize: 11, fontWeight: 600, padding: '2px 5px', borderRadius: 3, marginBottom: 2, background: isPast ? 'rgba(170,170,170,0.3)' : color, color: isPast ? 'rgba(255,255,255,0.8)' : '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: isPast ? 'line-through' : 'none', cursor: isPast ? 'default' : 'grab', opacity: draggedId === b.id ? 0.4 : isToday ? 1 : isPast ? 0.4 : 0.55 }}>
                            {fmtClock(b.start_time)} · {b.profiles?.full_name?.split(' ')[0] ?? '?'}
                          </div>
                        )
                      })}
                      {extra > 0 && <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--brand-primary-text)', padding: '0 4px' }}>+{extra} more</div>}
                      </div>
                      {busy && (
                        <div className="hidden md:flex flex-col" data-testid="month-busy" style={{ gap: 8, marginTop: 8 }}>
                          <StatusDots colors={dayBookings.map(boardDot)} />
                          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>{fmtClock(startTimes[0])} to {fmtClock(startTimes[startTimes.length - 1])}</div>
                          <button type="button" data-testid="month-open-day" className="bd-more self-start" onClick={e => { e.stopPropagation(); setBoardDate(date); setViewMode('day') }}>Open day</button>
                        </div>
                      )}
                    </div>
                  )
                })
              })()}
            </div>
            <BoardKey />
          </div>
        ) : viewMode === 'week' ? (
          <div className="flex flex-col gap-3">
            <WeekHero s={weekSum} waiting={weekWaiting} />
            <div className="hidden md:block bd-card" data-testid="week-grid-web" style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              <table className="bd-table w-full table-fixed text-sm border-collapse">
                <thead>
                  <tr>
                    <th className="bd-th px-3 py-2 text-left whitespace-nowrap" style={{ width: 84, fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', background: 'var(--bg-raised)', color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', borderRight: '1px solid var(--border)' }}>Court</th>
                    {weekDates.map(d => (
                      <th key={d} className="bd-th px-2 py-2 whitespace-nowrap text-center" style={{ fontSize: 12, letterSpacing: 0.2, color: 'var(--text-primary)', background: 'var(--bg-raised)', opacity: d === today ? 1 : d < today ? 0.55 : 0.8, fontWeight: d === today ? 800 : 700, borderBottom: '1px solid var(--border)', borderRight: '1px solid var(--border)' }}
                          data-today={d === today ? 'true' : undefined}>
                        {d === today
                          ? <span data-testid="today-date" style={{ display: 'inline-block', background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', borderRadius: 14, padding: '7px 18px', boxShadow: 'var(--today-block-shadow)' }}>{formatDateCompact(d)}</span>
                          : <span style={{ display: 'inline-block', padding: '7px 0' }}>{formatDateCompact(d)}</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {venueCourts.map((court: any, rowIdx: number) => (
                    <tr key={court.id}>
                      <td className="px-3 font-medium whitespace-nowrap text-center" style={{ height: MONTH_CELL_HEIGHT, fontSize: 12, background: 'transparent', color: 'var(--text-primary)', borderBottom: 'none', borderRight: 'none' }}>
                        <CourtTile name={court.name} plain />
                      </td>
                      {weekDates.map((d, colIdx) => {
                        const dayBookings = bookings.filter((b: any) => b.date === d && b.court_id === court.id && b.status !== 'cancelled')
                        const show = dayBookings.slice(0, 2)
                        const extra = dayBookings.length - show.length
                        const busy = dayBookings.length > 2 || ['full', 'closed'].includes(cellAt(court.id, d).state)
                        return (
                          <td key={d} className="bd-td align-middle" data-today={d === today ? 'true' : undefined}
                            // Day and Month both let you drag a booking to a new
                            // slot; Week never did, so the one view that shows a
                            // whole week at a glance was the one you couldn't
                            // rearrange in. A week cell is a court and a day, so
                            // a drop moves both and keeps the time.
                            onDragOver={e => { if (d >= today) { e.preventDefault(); setDragOverCell(`${court.id}-${d}`) } }}
                            onDragLeave={() => setDragOverCell(prev => (prev === `${court.id}-${d}` ? null : prev))}
                            onDrop={e => {
                              e.preventDefault()
                              setDragOverCell(null)
                              const id = e.dataTransfer.getData('text/booking-id') || draggedId
                              setDraggedId(null)
                              if (!id || d < today) return
                              const dragged = bookings.find((bk: any) => bk.id === id)
                              if (dragged && dragged.date === d && dragged.court_id === court.id) return
                              moveBooking(id, { newDate: d, newCourtId: court.id })
                            }}
                            style={{
                            height: MONTH_CELL_HEIGHT,
                            padding: busy ? 4 : 8,
                            background: dragOverCell === `${court.id}-${d}` && d >= today
                              ? 'var(--brand-primary-muted)'
                              : 'var(--board-cell)',
                            borderRadius: 14,
                          }}>
                            {busy && <WeekTile c={cellAt(court.id, d)} name={`${court.name}, ${formatDate(d)}`} past={d < today} onOpen={() => { setBoardDate(d); setViewMode('day') }} />}
                            {!busy && show.map((b: any) => {
                              const appearance = cellAppearance(b)
                              return (
                                <div key={b.id} className="truncate money-bubble" data-kind={boardKind(b)}
                                  draggable={d >= today && !moving}
                                  onDragStart={e => {
                                    e.dataTransfer.setData('text/booking-id', b.id)
                                    e.dataTransfer.effectAllowed = 'move'
                                    setDraggedId(b.id)
                                  }}
                                  onDragEnd={() => { setDraggedId(null); setDragOverCell(null) }}
                                  style={{ ...moneyVars(boardKind(b)), fontSize: 11, fontWeight: 800, padding: '4px 8px', borderRadius: 99, marginBottom: 4, textAlign: 'center', letterSpacing: '-0.01em', cursor: b.status === 'blocked' ? 'default' : d >= today ? 'grab' : 'pointer', opacity: draggedId === b.id ? 0.4 : d === today ? 1 : d < today ? 0.4 : 0.55 }}
                                  title={b.status === 'blocked' ? undefined : 'Click to view players and payment status; drag to another day or court'}
                                  onClick={() => {
                                    if (b.status === 'blocked') return
                                    setRosterBooking({
                                      id: b.id,
                                      title: `${court.name} · ${fmtClockRange(b.start_time, b.end_time)}`,
                                      subtitle: `${formatDate(d)} · ${publicBookingIdSet.has(b.id) ? 'Open play' : 'Regular booking'}`,
                                    })
                                  }}>
                                  {b.status === 'pending' && <><Dot color={BOARD_DOT.owe} size={7} />{' '}</>}{fmtClock(b.start_time)} · {appearance.label}
                                </div>
                              )
                            })}
                            {!busy && extra > 0 && (
                              <div onClick={() => setDayDetail(d)} style={{ fontSize: 10, fontWeight: 700, color: 'var(--brand-primary-text)', padding: '0 4px', cursor: 'pointer' }}>
                                +{extra} more
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phones: courts across the top, the week's dates down the side. The
                desktop grid above has a column per day, which on a phone leaves
                each date about forty pixels and the labels run into each other.
                A club has a handful of courts but seven days, so the long
                direction goes down the page, where scrolling is natural. Tap a
                booking to see its players; "+N more" opens that day. */}
            <div className="md:hidden rounded-[20px] p-2.5 overflow-x-auto" data-testid="week-grid-phone" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <div className="grid gap-1.5 items-stretch" style={{ gridTemplateColumns: `50px repeat(${venueCourts.length}, minmax(${venueCourts.length > 4 ? '58px' : '0'}, 1fr))` }}>
                <span />
                {venueCourts.map((court: any) => <span key={court.id} className="flex items-center justify-center pb-1"><CourtTile name={court.name} /></span>)}
                {weekDates.map(d => (
                  <Fragment key={d}>
                    <button type="button" onClick={() => { setBoardDate(d); setViewMode('day') }} aria-label={`Open ${formatDate(d)}`} className="rounded-[12px] text-[12px] font-extrabold leading-tight" style={d === today ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)' } : { color: 'var(--text-primary)' }}>{formatDateCompact(d)}</button>
                    {venueCourts.map((court: any) => {
                      const c = cellAt(court.id, d), rows = bookings.filter((b: any) => b.date === d && b.court_id === court.id && b.status !== 'cancelled').sort((x: any, y: any) => x.start_time.localeCompare(y.start_time))
                      // One or two bookings: their times, each opening its details. More than that: how full the day is.
                      if (rows.length === 0 || rows.length > 2 || c.state === 'full' || c.state === 'closed') return <WeekTile key={court.id} compact c={c} name={`${court.name}, ${formatDate(d)}`} past={d < today} onOpen={() => { setBoardDate(d); setViewMode('day') }} />
                      return (
                        <span key={court.id} className="flex flex-col gap-1 justify-center rounded-[12px] p-1" style={{ minHeight: 46, background: 'var(--bg-base)', border: '1px solid var(--border)', opacity: d < today ? 0.55 : 1 }}>
                          {rows.map((b: any) => {
                            const look = cellAppearance(b)
                            return b.status === 'blocked'
                              ? <span key={b.id} className="text-center rounded-[7px] text-[10.5px] font-bold py-[3px]" style={{ background: look.background, color: look.color }}>Blocked</span>
                              : <button key={b.id} type="button" data-testid="week-chip" className="rounded-[7px] text-[10.5px] max-[350px]:text-[8.5px] max-[350px]:tracking-tight font-extrabold whitespace-nowrap px-0" style={{ minHeight: rows.length === 1 ? 34 : 24, background: look.background, color: look.color }} aria-label={`${look.label}, ${fmtClockRange(b.start_time, b.end_time)}. See the booking`}
                                  onClick={() => setRosterBooking({ id: b.id, title: `${court.name} · ${fmtClockRange(b.start_time, b.end_time)}`, subtitle: `${formatDate(d)} · ${publicBookingIdSet.has(b.id) ? 'Open play' : 'Regular booking'}` })}>{fmtClock(b.start_time)}</button>
                          })}
                        </span>
                      )
                    })}
                  </Fragment>
                ))}
              </div>
            </div>
            {weekSum.tight && <StillOpen times={openTimes} offer={canSeeMoney && venueSlug && liveOffers !== null ? { venueSlug, slots: offerSlots } : null} onDay={d => { setBoardDate(d); setViewMode('day') }} />}
            <BoardKey />
          </div>
        ) : (
          <div>
            {/* Courts across the top, hours down the side. The other way round
                -- sixteen hourly columns sharing the width -- gave every
                booking about sixty pixels to say who was playing, which is
                why a single first name looked squashed and four of them were
                never going to fit. A court column is now several hundred
                pixels wide, and a two-hour booking is one tall block rather
                than a sliver. */}
            <div className="md:hidden">
              <DayPhone courts={venueCourts} rows={bookings.filter((b: any) => b.date === boardDate && b.status !== 'cancelled')} fromHour={rowFrom} hours={TIME_ROWS.length} nowMin={boardDate === today && clubNow > 0 ? clubNow : null} look={cellAppearance} head={name => <CourtHead name={name} />}
                onOpen={(b, court) => setRosterBooking({ id: b.id, title: `${court} · ${fmtClockRange(b.start_time, b.end_time)}`, subtitle: `${formatDate(boardDate)} · ${publicBookingIdSet.has(b.id) ? 'Open play' : 'Regular booking'}` })} />
            </div>
            <div className="hidden md:block rounded-[18px] overflow-x-auto pr-1.5 pl-2 pb-1.5" style={{ position: 'relative', background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            {(() => {
              // A true timeline: every hour is HOUR_PX tall whatever is booked, and a booking is placed by its own start and
              // end, to the minute. (Table rows used to stretch around a booking that started on the half hour, so a 11:30
              // booking sat in the 12 pm row and the rows below it moved from day to day.)
              const isPastDay = boardDate < today
              const fromMin = rowFrom * 60
              const toMin = (t: string) => parseInt(String(t).slice(0, 2), 10) * 60 + parseInt(String(t).slice(3, 5), 10)
              const dayBookings = bookings.filter((b: any) => b.date === boardDate && b.status !== 'cancelled')
              const dropOn = (courtId: string, time: string) => (e: any) => {
                e.preventDefault(); setDragOverCell(null)
                const id = e.dataTransfer.getData('text/booking-id') || draggedId
                setDraggedId(null)
                if (!id || isPastDay) return
                moveBooking(id, { newCourtId: courtId, newStartTime: time })
              }
              return (
                <div data-testid="day-timeline" style={{ display: 'grid', gridTemplateColumns: `58px repeat(${venueCourts.length}, minmax(110px, 1fr))`, minWidth: 58 + venueCourts.length * 110 }}>
                  <div className=" px-2 flex items-center" style={{ position: 'sticky', top: 0, zIndex: 3, height: HEAD_PX, background: 'var(--bg-surface)' }} />
                  {venueCourts.map((court: any) => (
                    <div key={court.id} className=" flex items-center justify-center" style={{ position: 'sticky', top: 0, zIndex: 3, height: HEAD_PX, background: 'var(--bg-surface)' }}><CourtHead name={court.name} /></div>
                  ))}
                  <div style={{ position: 'relative', height: TIME_ROWS.length * HOUR_PX }}>
                    {TIME_ROWS.map((t, i) => (
                      <span key={t} data-testid="day-hour" className="absolute left-1 whitespace-nowrap text-[11.5px] font-extrabold leading-none" style={{ top: i * HOUR_PX + 4, color: boardDate === today && nowHour === parseInt(t) ? 'var(--lime-text)' : 'var(--text-muted)' }}>{fmtHour(t)}</span>
                    ))}
                  </div>
                  {venueCourts.map((court: any) => (
                    <div key={court.id} style={{ position: 'relative', height: TIME_ROWS.length * HOUR_PX }} data-testid="day-col">
                      {TIME_ROWS.flatMap((t, i) => [0, 30].map(half => {
                        const time = `${t.slice(0, 2)}:${half ? '30' : '00'}`
                        const cellKey = `${court.id}-${time}`
                        const over = dragOverCell === cellKey && !isPastDay
                        return (
                          <div key={cellKey} data-over={over ? 'true' : undefined} data-testid="day-slot" data-slot={`${court.name}@${time}`}
                            onDragOver={e => { if (!isPastDay) { e.preventDefault(); setDragOverCell(cellKey) } }}
                            onDragLeave={() => setDragOverCell(prev => (prev === cellKey ? null : prev))}
                            onDrop={dropOn(court.id, time)}
                            style={{ position: 'absolute', left: 0, right: 0, top: (i + (half ? 0.5 : 0)) * HOUR_PX, height: HOUR_PX / 2, background: over ? 'var(--brand-primary-muted)' : undefined, borderTop: half ? undefined : '1px solid var(--border)' }} />
                        )
                      }))}
                      {dayBookings.filter((b: any) => b.court_id === court.id).map((b: any) => {
                        const appearance = cellAppearance(b)
                        const mins = (toMin(b.end_time) - toMin(b.start_time)) > 0 ? toMin(b.end_time) - toMin(b.start_time) : Number(b.duration_minutes) || 60
                        const blockTop = ((toMin(b.start_time) - fromMin) / 60) * HOUR_PX + 1.5
                        const blockHeight = Math.max(17, (mins / 60) * HOUR_PX - 3)
                        // A half-hour booking has room for one line: the name and the time side by side.
                        const oneLine = mins <= 30
                        return (
                          <Fragment key={b.id}>
                            <div
                              draggable={!isPastDay && !moving}
                              onDragStart={e => {
                                e.dataTransfer.setData('text/booking-id', b.id)
                                e.dataTransfer.effectAllowed = 'move'
                                setDraggedId(b.id)
                              }}
                              onDragEnd={() => { setDraggedId(null); setDragOverCell(null) }}
                              onClick={() => {
                                if (b.status === 'blocked') return
                                setRosterBooking({
                                  id: b.id,
                                  title: `${court.name} · ${fmtClockRange(b.start_time, b.end_time)}`,
                                  subtitle: `${formatDate(boardDate)} · ${publicBookingIdSet.has(b.id) ? 'Open play' : 'Regular booking'}`,
                                })
                              }}
                              title={b.status === 'blocked' ? undefined : 'Click to view players and payment status; drag to reschedule'}
                              className={`flex items-center justify-center px-2 ${oneLine ? 'flex-row gap-2' : 'flex-col'}`}
                              data-testid="day-block" data-start={b.start_time.slice(0, 5)} data-end={b.end_time.slice(0, 5)}
                              style={{ position: 'absolute', left: 3, right: 3, top: blockTop, height: blockHeight, zIndex: 1, lineHeight: 1.2, fontSize: 13, fontWeight: 800, borderRadius: 9, background: appearance.background, color: appearance.color, cursor: isPastDay ? 'default' : 'grab', opacity: draggedId === b.id ? 0.4 : 1 }}>
                              <span className="truncate min-w-0 max-w-full">{appearance.label}</span>
                              <span className="whitespace-nowrap" style={{ fontSize: 11, fontWeight: 600, opacity: 0.9 }}>
                                {fmtClockRange(b.start_time, b.end_time)}
                              </span>
                              {b.status === 'pending' && <span className="absolute rounded-full" title="Not paid" data-testid="not-paid-dot" style={{ right: 6, top: 6, width: 8, height: 8, background: BOARD_DOT.owe, boxShadow: '0 0 0 2px #1c418f' }} />}
                            </div>
                          </Fragment>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )
            })()}
            {dayNowTop != null && <div data-testid="board-now-line" className="hidden md:block" style={{ position: 'absolute', left: 58, right: 0, top: dayNowTop, borderTop: '2px solid var(--lime-text)', opacity: 0.85, zIndex: 1, pointerEvents: 'none' }} />}
            </div>
            <BoardKey hint={boardDate >= today ? 'Drag a booking to another court or time' : undefined} />
          </div>
        )}

        {dayDetail && (() => {
          const detailBookings = bookings
            .filter((b: any) => b.date === dayDetail && venueCourts.some((c: any) => c.id === b.court_id) && b.status !== 'cancelled')
            .sort((a: any, b: any) => a.start_time.localeCompare(b.start_time))
          const detailDate = new Date(dayDetail + 'T00:00:00')
          return (
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4"
              style={{ background: 'rgba(5,10,18,0.6)' }}
              onClick={e => e.target === e.currentTarget && setDayDetail(null)}>
              <div className="sheet-panel rounded-t-[22px] sm:rounded-[22px] w-full max-w-md max-h-[80vh] flex flex-col"
                style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
                <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <div className="font-semibold text-base" style={{ color: 'var(--text-primary)' }}>
                      {formatDate(dayDetail)}
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {detailBookings.length} {detailBookings.length === 1 ? 'booking' : 'bookings'}
                    </div>
                  </div>
                  <button onClick={() => setDayDetail(null)} className="w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>✕</button>
                </div>
                <div className="overflow-y-auto px-5 py-3 space-y-2">
                  {detailBookings.map((b: any) => {
                    const color = colorMap[b.court_id] ?? 'var(--brand-primary)'
                    return (
                      <div key={b.id} className="rounded-xl p-3" style={{ background: 'var(--bg-raised)' }}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
                            <div className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                              {b.profiles?.full_name ?? 'Unknown player'}
                            </div>
                          </div>
                          <div className="text-sm shrink-0" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display), Manrope, sans-serif', fontWeight: 700 }}>
                            {b.price_nzd > 0 ? formatPrice(b.price_nzd, currencyForVenueSlug(b.courts?.venue_slug)) : '—'}
                          </div>
                        </div>
                        <div className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                          {b.courts?.name} · {fmtClockRange(b.start_time, b.end_time)}
                        </div>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                            style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>
                            {b.status}
                          </span>
                          <span className="text-[10px] capitalize" style={{ color: 'var(--text-subtle)' }}>{b.payment_method?.replace('_', ' ')}</span>
                        </div>
                        {b.notes && (
                          <div className="text-xs mt-1.5 italic" style={{ color: 'var(--text-subtle)' }}>{b.notes}</div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })()}
        </div>
        {rosterBooking && (
          <div className="hidden md:block shrink-0" style={{ width: 272 }}>
            <BookingRosterModal
              inline
              bookingId={rosterBooking.id}
              title={rosterBooking.title}
              subtitle={rosterBooking.subtitle}
              currency={venueCurrency}
              onClose={() => setRosterBooking(null)}
              onMove={startMove(rosterBooking.id)}
              onCancel={async () => { if (await onCancel(rosterBooking.id)) setRosterBooking(null) }}
            />
          </div>
        )}
      </div>

      {/* Phone only: nowhere to dock, so it stays a bottom sheet. */}
      {rosterBooking && (
        <div className="md:hidden">
          <BookingRosterModal
            bookingId={rosterBooking.id}
            title={rosterBooking.title}
            subtitle={rosterBooking.subtitle}
            currency={venueCurrency}
            onClose={() => setRosterBooking(null)}
            onMove={startMove(rosterBooking.id)}
            onCancel={async () => { if (await onCancel(rosterBooking.id)) setRosterBooking(null) }}
          />
        </div>
      )}
      {move.sheet}
    </div>
  )
}
