'use client'

import { BallIcon, PinIcon, RepeatIcon } from '@/components/ui/Icons'
import Glyph from '@/components/ui/Glyph'
import { whyNot } from '@/lib/why'
import { fmtClock, fmtClockRange, fmtUntil } from '@/lib/clock'
import SidePanelLayout, { PanelCard, PanelRow } from '@/components/ui/SidePanelLayout'
import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase-browser'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import Image from 'next/image'
import { formatDate, addHours, localDateStr } from '@/lib/utils'
import { dayHours, dayKeyOfDate, DAY_PLURALS, slotTimes, toMinutes } from '@/lib/venue-hours'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { bookerShareCents, friendShareCents } from '@/lib/share-rules'
import BookingTicket from '@/components/booking/BookingTicket'
import CourtPicker from '@/components/booking/CourtPicker'
import { sortCourts } from '@/lib/court-pick'
import { weeksPhrase } from '@/lib/regular-pay'
import { planWeeks, seriesDates, weekdayPlural, WEEK_OPTIONS, type DatedBusy } from '@/lib/regulars-rules'
import { CLOSED_SHORT, closedLine, isOpenForBooking, weekFor, type VenueSettingsMap } from '@/lib/venue-settings'
import { currencyForRegion, formatPrice } from '@/lib/currency'
import { isPeakTime, computeCourtPrice, basePricePerHour, toCents } from '@/lib/pricing'
import { venueClock } from '@/lib/today'
import type { PriceTest } from '@/lib/price-tests'
import PayButton from '@/components/ui/PayButton'
import { giftToApply } from '@/lib/gift-cards'
import { bestOfferFor, priceWithOffer, type OfferLite } from '@/lib/offer-rules'
import { lastMinutePercent, type ClubIdea } from '@/lib/ideas'
import { BookRow } from '@/components/booking/BookCards'
import { memberDiscount, memberWindowDays, effectivePlans, planOf, type PlanRow } from '@/lib/plan-rules'
import NearMe from '@/components/booking/NearMe'
import type { Court, Profile } from '@/types/database'
import { VENUES, COUNTRIES, type Venue } from '@/lib/venues'
import { NO_AREA, citiesFirst, cityKm, type Area } from '@/lib/your-area'
import { SKILL_LEVELS } from '@/lib/skill-levels'
import { playSelectionSound, playBackSound } from '@/lib/sounds'
import { defaultRange } from '@/lib/matchmaking'
import { DEFAULT_RULE, bookingRuleLines, type CancellationRule } from '@/lib/cancellation-rules'
import LevelRangePicker from '@/components/booking/LevelRangePicker'
import { forgetClub } from '@/lib/club-link'
import { readBusy, readBusyDays, coversDays, busyByCourtFrom, dayBusynessFrom, type BusyDays } from '@/lib/court-busy'
import ComingSoonClubs from '@/components/clubs/ComingSoonClubs'

const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
// Everything the booking flow offers comes from this list, never VENUES
// directly. isLive used to be decorative here: it greyed a badge in the venue
// switcher and gated the admin board, but the booking flow offered every
// venue in the file regardless -- so a club PadelTech has no agreement with
// could be picked, booked and paid for.
// The choice you made on a step (shown when you come back to it): the same blue as the booking ticket.
// What you picked is white (ink on the light theme), never a blue ring on a blue button.
const PICKED = { background: 'var(--today-block-bg)', border: '1px solid transparent', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } as const

// Asking "which country?" when there is only one is a screen with a single
// answer on it. While PadelTech runs in New Zealand alone the step drops out
// of the flow entirely -- including for the back button and Android's back
// gesture, which both walk STEPS -- and returns on its own the first time a
// venue goes live somewhere else, with no code change.

const DURATIONS = [
  { value: 0.5, label: '30 min'  },
  { value: 1,   label: '60 min'  },
  { value: 1.5, label: '90 min'  },
  { value: 2,   label: '120 min' },
]

// The same length said in hours, for the second line of a duration tile --
// plenty of people think in "an hour and a half" rather than "90 min".
function hoursLabel(d: number) {
  if (d === 0.5) return '\u00bd hr'
  if (d === 1)   return '1 hr'
  if (d === 1.5) return '1\u00bd hr'
  return '2 hr'
}

function durationLabel(d: number) {
  if (d === 0.5) return '30 min'
  if (d === 1)   return '60 min'
  if (d === 1.5) return '90 min'
  return '120 min'
}

// Country, region and venue are only walked when we don't already know where
// this member plays. Onboarding asks for a home venue and stores it, so most
// bookings start at 'when'; "Change" on the when screen is what sends someone
// back to the top to pick somewhere else.
//
// Date, duration and time used to be three separate screens, with a fourth
// asking which court. They are one question -- when do you want to play, and
// for how long -- and the court is only a real question at the 5 venues of 36
// whose courts aren't all the same type. Everywhere else it asked someone to
// choose between four identical things. 'when' now carries all of it, and the
// court is assigned from whatever is actually free.
type Step = 'country' | 'region' | 'venue' | 'date' | 'duration' | 'time' | 'court' | 'confirm'

// A player in the split picker. splitCount is how many courts this member has
// already shared with them (from booking_splits) and is absent on a search
// result, which by definition is someone they may never have played with.
type Player = { id: string; full_name: string | null; nickname: string | null; skill_level?: string | null; home_venue_slug?: string | null; splitCount?: number }

export type MyWait = { id: string; venue_slug: string; date: string; start_time: string; duration_minutes: number; status: string }

const playerName = (p: Player) => p.nickname ?? p.full_name ?? 'Player'
// In the friend picker: first name and surname initial ("Sam M."), so two Sams can be told apart, and their initials.
const pickerName = (p: Player) => {
  const parts = String(p.full_name ?? '').trim().split(/\s+/).filter(Boolean)
  const first = p.nickname ?? parts[0] ?? 'Player'
  const last = parts.length > 1 ? parts[parts.length - 1] : ''
  return last && !first.toLowerCase().includes(last.toLowerCase()) ? `${first} ${last[0].toUpperCase()}.` : first
}
const pickerInitials = (p: Player) => {
  const parts = String(p.full_name ?? p.nickname ?? '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}
const PICKER_COLOURS = ['#7cc4ff', '#f0a36b', '#c4a8ff', '#5fd3a5', '#ff9db5', '#d4f53c']
const pickerColour = (id: string) => PICKER_COLOURS[Array.from(id).reduce((n, c) => n + c.charCodeAt(0), 0) % PICKER_COLOURS.length]
// "Sam", "Sam and Jo", "Sam, Jo and Alex"
const joinNames = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

function dateLabel(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00')
  return { day: DAYS[d.getDay()], num: d.getDate(), month: MONTHS[d.getMonth()] }
}

export default function BookingFlow({
    courts,
    profile,
    userId,
    recentPlayers = [],
    venueSettings = {},
    waits = [],
    waitlistOn = false,
    liveSlugs,
    soonSlugs = [],
    myClubWaits = [],
    waitPrefill = null,
    regularsOn = false,
    prepayOn = false,
    rules = {},
    header = null,
    regularRules = {},
    offers = [],
    offerPrefill = null,
    area = NO_AREA,
    plans = [],
    priceTests = [],
    clubIdeas = [],
    todayStr,
    initialBusy,
  }: {
    courts: Court[]
    profile: Profile
    userId: string
    recentPlayers?: Player[]
    // Opening hours and whether each club is open for booking. A club with no
    // entry is open 07:00-22:00, as every club was before hours existed.
    venueSettings?: VenueSettingsMap
    // The player's own active waits, whether the waitlist is switched on in the
    // database, and (when they tapped "a court opened" in a notification) the
    // time to open straight onto.
    waits?: MyWait[]
    waitlistOn?: boolean
    // The clubs players can book (switched on in Clubs and fees). Left out, every club in the app's list.
    liveSlugs?: string[]
    // Coming soon clubs (shown, not bookable) and the ones this player already asked to hear about.
    soonSlugs?: string[]
    myClubWaits?: string[]
    waitPrefill?: { venueSlug: string; date: string; durationMinutes: number; time?: string; courtName?: string | null } | null
    // Each club's cancellation rule: shown on the confirm screen before anyone pays.
    rules?: Record<string, CancellationRule>
    // Whether weekly regulars are switched on in the database, and each club's own
    // rules for them (a club can turn them off or cap how many courts they hold at peak).
    regularsOn?: boolean
    prepayOn?: boolean
    header?: React.ReactNode
    regularRules?: Record<string, { enabled: boolean; peakCap: number | null }>
    // "Fill my empty courts" offers open right now, and (from an offer notification)
    // the club and day to open straight onto.
    offers?: OfferLite[]
    // The clubs' starter ideas (Ideas): last-minute deals take money off a court booked close to its start.
    clubIdeas?: ClubIdea[]
    offerPrefill?: { venueSlug: string; date: string } | null
    // Your area (home club, else where you're connecting from): the city list starts in your country, your city first.
    area?: Area
    // Every club's membership plans (empty until clubs have set their own). A member's
    // discount and how far ahead they can book come from their plan at their home club.
    plans?: PlanRow[]
    // Price tests owners are trying at their clubs (Suggestions): they change the price shown, as the server's check does.
    priceTests?: PriceTest[]
    // Positions clubs' owners have set for themselves (otherwise the built-in ones are used).
    // "Today" as the server saw it, so the first render matches the server's HTML; replaced by the viewer's own date after load.
    todayStr?: string
    // Taken slots for the days shown first (see BusyDays), sent with the page.
    initialBusy?: BusyDays | null
  }) {
  // Everything the booking flow offers comes from these, never VENUES directly: only clubs that are live.
  const LIVE_VENUES = VENUES.filter(v => (liveSlugs ? liveSlugs.includes(v.slug) : v.isLive))
  const REGIONS = LIVE_VENUES.map(v => v.region).filter((r, i, arr) => arr.indexOf(r) === i)
  const LIVE_COUNTRIES = COUNTRIES.filter(c => c.regions.some(r => REGIONS.includes(r)))
  const ONLY_COUNTRY = LIVE_COUNTRIES.length === 1 ? LIVE_COUNTRIES[0].name : null
  const SOON_VENUES = VENUES.filter(v => soonSlugs.includes(v.slug) && !LIVE_VENUES.includes(v))
  const soonFor = (region: string | null) => SOON_VENUES.filter(v => v.region === region).map(v => ({ slug: v.slug, name: v.name, area: v.address.split(',').map(x => x.trim()).find(x => x && x !== v.region && !/\d/.test(x)) ?? v.region }))
  const STEPS: Step[] = [...(ONLY_COUNTRY ? [] : (['country'] as Step[])), 'region', 'venue', 'date', 'duration', 'time', 'court', 'confirm']
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()

  // Onboarding asked where they play and saved it. Walking them through
  // country -> region -> venue again on every booking, to arrive at the club
  // they already named, was three taps of pure ceremony.
  // With only one club taking bookings there's nothing to choose either: start at that club (Where still has Change,
  // which shows the clubs coming soon).
  const homeVenue = LIVE_VENUES.find(v => v.slug === (profile as any)?.home_venue_slug) ?? (LIVE_VENUES.length === 1 ? LIVE_VENUES[0] : null)
  const homeCountry = homeVenue
    ? COUNTRIES.find(c => c.regions.includes(homeVenue.region))?.name ?? null
    : null

  // Your country, when it has clubs taking bookings: the city step opens there and the country step is skipped
  // ("Playing in another country? Change" still reaches it).
  const areaCountry = area.country && LIVE_COUNTRIES.some(c => c.name === area.country) ? area.country : null
  const startCountry = homeCountry ?? ONLY_COUNTRY ?? areaCountry
  const [step, setStep] = useState<Step>(homeVenue ? 'date' : startCountry && STEPS[0] === 'country' ? 'region' : STEPS[0])
  const [country, setCountry] = useState<string | null>(startCountry)
  const [region, setRegion] = useState<string | null>(homeVenue?.region ?? null)
  const [venue, setVenue] = useState<Venue | null>(homeVenue)
  // Changing where you play goes back to the cities of the country you're in, not to the list of countries.
  const whereStart = (): Step => (country && STEPS[0] === 'country' ? 'region' : STEPS[0])
  // "Clubs near me" replaces the steps while it is open.
  const [nearOpen, setNearOpen] = useState(false)
  const currency = currencyForRegion(venue?.region)
  // The member's plan at their home club decides the discount and how many days
  // ahead they can book there; at any other club they get that club's normal terms.
  const tier = profile?.membership_tier ?? 'casual'
  const homeSlug: string | null = (profile as any)?.home_venue_slug ?? null
  const discount = memberDiscount(plans, { tier, homeSlug, bookingSlug: venue?.slug ?? homeSlug })
  const [baseDay, setBaseDay] = useState(todayStr ?? localDateStr())
  // Days run on the club's own clock (its time zone), so a player whose phone is set elsewhere still sees the club's today.
  useEffect(() => { setBaseDay(venue ? venueClock(venue.slug, Date.now()).date : localDateStr()) }, [venue?.slug])
  const addDaysStr = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
  const dates = Array.from({ length: memberWindowDays(plans, { tier, homeSlug, venueSlug: venue?.slug ?? homeSlug }) }, (_, i) => addDaysStr(baseDay, i))
  const [date, setDate] = useState<string | null>(null)
  // Most people book an hour. Defaulting it means the time grid has something
  // to show the moment a date is picked, instead of an empty screen waiting
  // on a question most members answer the same way every time.
  const [duration, setDuration] = useState<number | null>(1)
  const [courtTypeFilter, setCourtTypeFilter] = useState<string | null>(null)
  const [time, setTime] = useState<string | null>(null)
  // The court the player chose on the "Which court?" step. null means any court: we pick the lowest-numbered free one.
  const [pickedCourtId, setPickedCourtId] = useState<string | null>(null)
  const courtChoiceRef = useRef(false)
  const [busyByCourt, setBusyByCourt] = useState<Record<string, Set<number>>>({})
  // ?open=1 (Open play's "Start an open game"): the booking starts with Open play already on.
  const [makePublic, setMakePublic] = useState(() => searchParams.get('open') === '1')
  const [matchType, setMatchType] = useState<'casual' | 'competitive'>('casual')
  const [matchNotes, setMatchNotes] = useState('')
  // The level range for an open game: a step either side of the booker's own
  // rating to start with, or every level for someone with no rating yet.
  const myRating = (profile as any)?.skill_rating !== null && (profile as any)?.skill_rating !== undefined && Number.isFinite(Number((profile as any).skill_rating)) ? Number((profile as any).skill_rating) : null
  const [levelRange, setLevelRange] = useState(() => defaultRange(myRating))
  const [openToAll, setOpenToAll] = useState(myRating === null)
  const [splitEnabled, setSplitEnabled] = useState(false)
  const [splitPlayers, setSplitPlayers] = useState<string[]>([])
  // Seats held open for friends who have no account yet. Each becomes a share
  // of the court with a link on it (see /api/invites/create); the friend takes
  // it by opening the link and signing up.
  const [inviteSeats, setInviteSeats] = useState(0)
  // First come, first serve: the open spots go to whoever pays first (one shared link, no named friends).
  const [firstCome, setFirstCome] = useState(false)
  // Whether the database has what invite links need. The control only appears
  // once this is known to be true -- offering it and failing after the court is
  // held would be worse than not offering it.
  const [invitesAvailable, setInvitesAvailable] = useState(false)
  const [playerQuery, setPlayerQuery] = useState('')
  const [playerResults, setPlayerResults] = useState<Player[]>([])
  const [searchingPlayers, setSearchingPlayers] = useState(false)
  // Everyone we've been able to name so far, so a player picked from a search
  // result keeps their name on screen after the search box is cleared.
  const [knownPlayers, setKnownPlayers] = useState<Record<string, Player>>(
    () => Object.fromEntries(recentPlayers.map(p => [p.id, p])),
  )

  // "Invite to a game" on a player's page (/book?with=<player>): that player starts the booking already added as a
  // friend sharing the court. Read once; the booker can still take them off at the players step.
  const withParam = searchParams.get('with')
  const appliedWith = useRef<string | null>(null)
  useEffect(() => {
    if (!withParam || appliedWith.current === withParam) return
    // One player (Invite to a game) or several, comma separated ("Book it and split" from a game chat's rematch).
    const ids = withParam.split(',').filter(id => /^[0-9a-f-]{36}$/i.test(id) && id !== profile?.id).slice(0, 3)
    if (!ids.length) return
    appliedWith.current = withParam
    supabase.from('profiles').select('id, full_name, nickname').in('id', ids).then(({ data }: any) => {
      const found = (data ?? []) as any[]
      if (!found.length) return
      setKnownPlayers(prev => ({ ...prev, ...Object.fromEntries(found.map(p => [p.id, p])) }))
      setSplitEnabled(true)
      setSplitPlayers(prev => Array.from(new Set([...prev, ...found.map(p => p.id)])))
      toast.success(found.length === 1 ? `${playerName(found[0])} is added to your game. Pick a court and time.` : `${found.map(playerName).join(', ')} are added to your game.`)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withParam])

  // Debounced name search. The page no longer ships the whole member directory,
  // so anyone outside this member's split history is found by typing a name.
  useEffect(() => {
    const term = playerQuery.trim()
    if (term.length < 2) {
      setPlayerResults([])
      setSearchingPlayers(false)
      return
    }
    setSearchingPlayers(true)
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/players/search?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        const body = await res.json()
        const found: Player[] = body.players ?? []
        setPlayerResults(found)
        setKnownPlayers(prev => ({ ...prev, ...Object.fromEntries(found.map(p => [p.id, p])) }))
      } catch (err) {
        if ((err as Error).name !== 'AbortError') setPlayerResults([])
      } finally {
        setSearchingPlayers(false)
      }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [playerQuery])
  const [submitting, setSubmitting] = useState(false)
  // Gift credit per club (cents). It comes off first at checkout, switched on by itself; the player can switch it off.
  const [giftBalance, setGiftBalance] = useState<Record<string, number>>({})
  const [useGift, setUseGift] = useState(true)
  useEffect(() => {
    fetch('/api/gift-cards').then(r => (r.ok ? r.json() : null))
      .then(b => { if (Array.isArray(b?.balances)) setGiftBalance(Object.fromEntries(b.balances.map((x: any) => [x.venueSlug, Number(x.cents) || 0]))) })
      .catch(() => { /* no gift credit shown: the safe way for this to fail */ })
  }, [])
  // Taken slots for the days on screen: sent with the page for the club it opens on, read here for any other club.
  // From them, "busy at a glance" on the date picker (how much of the club's court-time is booked each day, so a
  // quiet day shows without tapping into each) and a tapped day's free times, with no wait.
  const [busyDays, setBusyDays] = useState<BusyDays | null>(initialBusy ?? null)
  const datesKey = dates.join(',')
  useEffect(() => {
    if (!venue) return
    const ids = courts.filter(c => (c as any).venue_slug === venue.slug).map(c => c.id)
    if (ids.length === 0 || coversDays(busyDays, venue.slug, dates)) return
    let cancelled = false
    readBusyDays(supabase, ids, dates).then(rows => { if (!cancelled) setBusyDays({ venue: venue.slug, dates, rows }) })
      .catch(() => { /* no signal: the labels just don't show */ })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.slug, datesKey])
  const dateBusyness: Record<string, number> = venue && busyDays?.venue === venue.slug
    ? dayBusynessFrom(busyDays.rows, dates, courts.filter(c => (c as any).venue_slug === venue.slug).length)
    : {}

  const busynessLabel = (ratio: number | undefined) => {
    if (ratio === undefined) return null
    if (ratio < 0.2) return { text: 'Quiet', color: 'var(--brand-primary-text)' }
    if (ratio < 0.5) return { text: 'Moderate', color: 'var(--busy-amber)' }
    return { text: 'Busy', color: 'var(--busy-amber)' }
  }

  const [isRebooking, setIsRebooking] = useState(false)

  // Waitlist: the player's active waits (kept locally so a tile flips the moment
  // they join or stop), and the "Notify me" sheet for one start time.
  const [myWaits, setMyWaits] = useState<MyWait[]>(waits)
  const [waitSheet, setWaitSheet] = useState<string | null>(null)
  const [waitBusy, setWaitBusy] = useState(false)
  const waitFor = (t: string) => venue && date
    ? myWaits.find(w => w.venue_slug === venue.slug && w.date === date && w.start_time.slice(0, 5) === t && w.status !== 'cancelled') ?? null
    : null

  // Arriving from a "a court just opened" notification: open on that club, day
  // and length so the time they wanted is a tap away.
  // Runs again when the link changes while this screen is already open (tapping
  // the notification from the book page), but not on a plain refresh of the same data.
  const wlParam = searchParams.get('wl')
  const appliedPrefill = useRef<string | null>(null)
  const usualPending = useRef<{ time: string; courtName: string | null } | null>(null)
  useEffect(() => {
    if (wlParam !== '1' || !waitPrefill) return
    const key = `${waitPrefill.venueSlug}|${waitPrefill.date}|${waitPrefill.durationMinutes}`
    if (appliedPrefill.current === key) return
    const v = LIVE_VENUES.find(x => x.slug === waitPrefill.venueSlug)
    if (!v) return
    appliedPrefill.current = key
    if (!isOpenForBooking(venueSettings, v.slug)) { toast.error(closedLine(v.name)); return }   // switched off since the link was sent
    setCountry(COUNTRIES.find(c => c.regions.includes(v.region))?.name ?? null)
    setRegion(v.region)
    setVenue(v)
    setDate(waitPrefill.date)
    if (waitPrefill.durationMinutes > 0) setDuration(waitPrefill.durationMinutes / 60)
    setTime(null)
    setStep('time')
    // "Book your usual" also names the time and court: picked once that day's courts have loaded (see below).
    usualPending.current = waitPrefill.time ? { time: waitPrefill.time, courtName: waitPrefill.courtName ?? null } : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wlParam, waitPrefill?.venueSlug, waitPrefill?.date, waitPrefill?.durationMinutes])

  // Arriving from an offer notification: open on that club and day.
  const offerParam = searchParams.get('offer')
  const appliedOffer = useRef<string | null>(null)
  useEffect(() => {
    if (offerParam !== '1' || !offerPrefill) return
    const key = `${offerPrefill.venueSlug}|${offerPrefill.date}`
    if (appliedOffer.current === key) return
    const v = LIVE_VENUES.find(x => x.slug === offerPrefill.venueSlug)
    if (!v) return
    appliedOffer.current = key
    if (!isOpenForBooking(venueSettings, v.slug)) { toast.error(closedLine(v.name)); return }
    setCountry(COUNTRIES.find(c => c.regions.includes(v.region))?.name ?? null)
    setRegion(v.region)
    setVenue(v)
    setDate(offerPrefill.date)
    setDuration(1)
    setTime(null)
    setStep('time')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerParam, offerPrefill?.venueSlug, offerPrefill?.date])

  // Arriving from a club's own booking link (/book?club=slug): open on that club, ready to pick the day.
  const clubParam = searchParams.get('club')
  const appliedClub = useRef<string | null>(null)
  const wantedAt = useRef<string | null>(null)
  useEffect(() => {
    if (!clubParam || appliedClub.current === clubParam) return
    const v = LIVE_VENUES.find(x => x.slug === clubParam)
    if (!v) return
    appliedClub.current = clubParam
    if (!isOpenForBooking(venueSettings, v.slug)) { forgetClub(); toast.error(closedLine(v.name)); return }   // the club has paused booking
    setCountry(COUNTRIES.find(c => c.regions.includes(v.region))?.name ?? null)
    setRegion(v.region)
    setVenue(v)
    setTime(null)
    // A free time tapped on the club's page (&date=...&at=...): open on that day and ask how long; the time is picked
    // for them once they choose a length, if it is still free for that long.
    const d = searchParams.get('date'), at = searchParams.get('at')
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && at && /^\d{2}:\d{2}$/.test(at)) {
      wantedAt.current = at
      setDate(d)
      setStep('duration')
    } else {
      setDate(null)
      setStep('date')
    }
    forgetClub() // the link has done its job; don't pull later logins back here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubParam])

  const joinWait = async (t: string) => {
    if (!venue || !date || !duration) return
    setWaitBusy(true)
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ venueSlug: venue.slug, date, time: t, durationMinutes: Math.round(duration * 60) }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(body.error ?? 'Could not save. Please try again.'); return }
      setMyWaits(prev => prev.some(w => w.venue_slug === venue.slug && w.date === date && w.start_time.slice(0, 5) === t) ? prev : [...prev, {
        id: `new-${venue.slug}-${date}-${t}`, venue_slug: venue.slug, date, start_time: `${t}:00`, duration_minutes: Math.round(duration * 60), status: 'waiting',
      }])
      toast.success(`We'll tell you if ${fmtClock(t)} opens up.`)
      setWaitSheet(null)
      router.refresh()
    } catch {
      toast.error('Could not save. Please try again.')
    } finally {
      setWaitBusy(false)
    }
  }

  const stopWait = async (t: string) => {
    const w = waitFor(t)
    if (!w) return
    setWaitBusy(true)
    try {
      // A wait just added in this session has a placeholder id until the page reloads.
      let id = w.id
      if (id.startsWith('new-')) {
        const { data } = await supabase.from('waitlist' as any).select('id').eq('venue_slug', w.venue_slug).eq('date', w.date).eq('start_time', w.start_time).in('status', ['waiting', 'notified']).maybeSingle()
        id = (data as any)?.id ?? ''
      }
      if (!id) { setMyWaits(prev => prev.filter(x => x !== w)); setWaitSheet(null); return }
      const res = await fetch('/api/waitlist/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      if (!res.ok) { toast.error('Could not stop waiting. Please try again.'); return }
      setMyWaits(prev => prev.filter(x => x.id !== w.id))
      toast.success('You are no longer waiting for that time.')
      setWaitSheet(null)
      router.refresh()
    } catch {
      toast.error('Could not stop waiting. Please try again.')
    } finally {
      setWaitBusy(false)
    }
  }

  // "Book again" from My Bookings links here with the same court + duration
  // as a past booking, skipping straight to picking a new date instead of
  // re-walking country -> region -> venue -> court -> duration.
  useEffect(() => {
    const courtId = searchParams.get('courtId')
    if (!courtId) return
    const rebookCourt = courts.find(c => c.id === courtId)
    const rebookVenue = rebookCourt ? VENUES.find(v => v.slug === (rebookCourt as any).venue_slug) : undefined
    if (!rebookCourt || !rebookVenue) return
    if (!isOpenForBooking(venueSettings, rebookVenue.slug)) { toast.error(closedLine(rebookVenue.name)); return }
    const rebookCountry = COUNTRIES.find(c => c.regions.includes(rebookVenue.region))?.name ?? null

    setCountry(rebookCountry)
    setRegion(rebookVenue.region)
    setVenue(rebookVenue)
    // Keep the court's type rather than the court itself: the same slot on an
    // identical court is the same booking, and pinning court 3 would offer
    // fewer times than the venue actually has free.
    setCourtTypeFilter(rebookCourt.type ?? null)
    const durationParam = Number(searchParams.get('duration'))
    if (durationParam > 0) setDuration(durationParam / 60)
    setIsRebooking(true)
    setStep('date')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Availability across every court at the venue, not just one. The flow no
  // longer asks which court, so a time is offered when *any* court can take
  // it, and the court itself is chosen from what's free.
  useEffect(() => {
    if (!venue || !date) { setBusyByCourt({}); return }
    const ids = courts.filter(c => (c as any).venue_slug === venue.slug).map(c => c.id)
    if (ids.length === 0) { setBusyByCourt({}); return }
    // Shown at once from the days already loaded; then read again, in case a court went since the page opened.
    setBusyByCourt(coversDays(busyDays, venue.slug, [date]) ? busyByCourtFrom(busyDays.rows.filter(r => r.date === date), ids) : {})
    let cancelled = false
    readBusy(supabase, (q: any) => q
      .select('court_id, start_time, duration_minutes')
      .in('court_id', ids)
      .eq('date', date)
      .in('status', ['confirmed', 'blocked']), { strict: true })
      .then((data: any) => { if (!cancelled) setBusyByCourt(busyByCourtFrom(data ?? [], ids)) })
      .catch(() => { /* no signal: keep what's shown (from the page), never "all free" */ })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.slug, date, busyDays?.venue])

  // Courts at this venue, narrowed to the chosen type where the venue has
  // more than one (Wellington's singles/doubles, Camps Bay's indoor/outdoor).
  const venueCourts = venue ? courts.filter(c => (c as any).venue_slug === venue.slug) : []
  const courtTypes = Array.from(new Set(venueCourts.map(c => c.type))).sort()

  // Start times on offer: the club's own opening hours for the chosen day (07:00
  // to 22:00 until a club sets its own), and nothing at all on a day it is closed.
  const openingDay = venue && date ? dayHours(weekFor(venueSettings, venue.slug), date) : null
  const timeSlots = slotTimes(openingDay, 30)
  const closedOnDate = !!venue && !!date && !openingDay
  const selectableCourts = sortCourts(courtTypeFilter
    ? venueCourts.filter(c => c.type === courtTypeFilter)
    : venueCourts)
  // A club with one court has nothing to choose, so the step is skipped for it.
  const courtChoice = selectableCourts.length > 1
  courtChoiceRef.current = courtChoice

  // Every court that could take a booking of this length starting at `t`.
  // Ordered as the venue lists them, so the lowest-numbered free court wins
  // and bookings cluster rather than scattering across the venue.
  const freeCourtsAt = (t: string, forDuration: number | null = duration): Court[] => {
    if (!forDuration) return []
    const [h, m] = t.split(':').map(Number)
    const start = h * 60 + m
    // A time that has already started today can't be booked: it shows greyed out like a full one.
    if (venue && date && venueInstant(date, `${t}:00`, timezoneForVenueSlug(venue.slug)).getTime() <= Date.now()) return []
    // The club's own closing time that day (22:00 for a club that has set no hours).
    if ((start + forDuration * 60) > (openingDay ? toMinutes(openingDay.close) : 22 * 60)) return []
    return selectableCourts.filter(c => {
      const busy = busyByCourt[c.id]
      if (!busy) return true
      for (let offset = 0; offset < forDuration * 60; offset += 30) {
        if (busy.has(start + offset)) return false
      }
      return true
    })
  }

  const isSlotAvailable = (t: string) => freeCourtsAt(t).length > 0

  // The price beside each length: the lowest court price for that many hours on the chosen day, at the off-peak rate.
  // When the time is already known (a time tapped on the club's page), the price at that time, peak included, so it
  // matches what they pay. The club's own price: a member's discount only comes off when they pay.
  const fromPrice = (hours: number): string | null => {
    if (!date || selectableCourts.length === 0) return null
    const at = wantedAt.current
    const lowest = Math.min(...selectableCourts.map(c => at ? computeCourtPrice(c, date, at, hours, 0, priceTests) : toCents(c.price_per_hour * hours)))
    return Number.isFinite(lowest) ? formatPrice(lowest, currency) : null
  }

  // A start time someone can queue for: the club is open and has courts, the
  // whole booking fits inside opening hours, it hasn't started, and every court
  // at the club (any type) is taken -- so the only way in is a cancellation.
  const canWaitFor = (t: string): boolean => {
    if (!waitlistOn || !venue || !date || !duration || !openingDay || venueCourts.length === 0) return false
    if (!venueCourts.every(c => busyByCourt[c.id])) return false // availability not loaded yet
    const start = toMinutes(t)
    if (start < toMinutes(openingDay.open) || start + duration * 60 > toMinutes(openingDay.close)) return false
    if (venueInstant(date, `${t}:00`, timezoneForVenueSlug(venue.slug)).getTime() <= Date.now()) return false
    return venueCourts.every(c => {
      for (let off = 0; off < duration * 60; off += 30) if (busyByCourt[c.id].has(start + off)) return true
      return false
    })
  }

  // What the confirm screen names, and what the insert attempts first: the court the player picked if it is still free,
  // otherwise the lowest-numbered free court.
  const freeAtTime = time ? freeCourtsAt(time) : []
  const pickedCourt = pickedCourtId ? freeAtTime.find(c => c.id === pickedCourtId) ?? null : null
  const assignedCourt = time ? (pickedCourt ?? freeAtTime[0] ?? null) : null
  // The picked court is forgotten whenever the day, length or time changes.
  useEffect(() => { setPickedCourtId(null) }, [venue?.slug, date, duration, time, courtTypeFilter])

  // "Book your usual": once the day's courts and bookings have loaded, pick the usual time, then the usual court, and
  // go straight to Check and pay. If the usual court is taken, another free one; if nothing is free then, the time
  // step stays open and says so. Declared after the reset above, so the court picked here isn't cleared by it.
  useEffect(() => {
    const p = usualPending.current
    if (!p || !venue || !date || !duration) return
    if (venueCourts.length === 0 || !venueCourts.every(c => busyByCourt[c.id])) return // still loading
    const free = freeCourtsAt(p.time)
    if (free.length === 0) {
      usualPending.current = null
      toast(`${fmtClock(p.time)} is taken that day. Pick another time.`, { duration: 5000 })
      return
    }
    if (time !== p.time) { setTime(p.time); return }
    usualPending.current = null
    const same = p.courtName ? free.find(c => c.name === p.courtName) : null
    if (same) setPickedCourtId(same.id)
    else if (p.courtName && courtChoice) toast(`${p.courtName} is taken then, so you're on ${free[0].name}.`, { duration: 5000 })
    setStep('confirm')
  })

  // Weekly regular: "same time every <weekday>" for 4, 8 or 12 weeks. The first
  // week is this booking; the later weeks are booked around it by the server.
  const clubRegularRules = venue ? regularRules[venue.slug] : undefined
  const regularAllowed = regularsOn && !!venue && clubRegularRules?.enabled !== false
  const [regular, setRegular] = useState(false)
  const [regularWeeks, setRegularWeeks] = useState<number>(8)
  const [regularSkips, setRegularSkips] = useState<string[]>([])
  // How a regular is paid: week by week (the default) or every week now. And whether friends
  // chosen for this week's split share every later week too.
  const [prepay, setPrepay] = useState(false)
  // The confirm screen is three short questions, asked one at a time: who is playing, whether it is a
  // regular, then check and pay.
  const [confirmStage, setConfirmStage] = useState<'players' | 'regular' | 'pay'>('players')
  useEffect(() => { if (step === 'confirm') setConfirmStage('players') }, [step])
  const [splitAllWeeks, setSplitAllWeeks] = useState(true)
  const [futureBusy, setFutureBusy] = useState<DatedBusy[] | null>(null)
  // A different slot or length is a different regular: forget the weeks skipped.
  useEffect(() => { setRegularSkips([]) }, [date, time, duration, regularWeeks, venue?.slug])
  useEffect(() => {
    if (!regular || !regularAllowed || step !== 'confirm' || !venue || !date) return
    const ids = venueCourts.map(c => c.id)
    if (ids.length === 0) return
    let cancelled = false
    setFutureBusy(null)
    readBusy(supabase, (q: any) => q
      .select('court_id, date, start_time, duration_minutes, status, regular_id')
      .in('court_id', ids).in('date', seriesDates(date, regularWeeks).slice(1)).in('status', ['confirmed', 'blocked']))
      .then((data: any) => {
        if (cancelled) return
        setFutureBusy(((data ?? []) as any[]).map(b => ({ court_id: b.court_id, date: b.date, start_time: b.start_time, duration_minutes: b.duration_minutes, regular: !!b.regular_id && b.status === 'confirmed' })))
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regular, regularAllowed, step, venue?.slug, date, regularWeeks])
  const regularPlan = regular && regularAllowed && assignedCourt && date && time && duration && futureBusy && venue
    ? planWeeks({
        dates: seriesDates(date, regularWeeks).slice(1), startTime: time, durationMin: Math.round(duration * 60),
        courts: sortCourts(venueCourts.filter(c => c.type === assignedCourt.type)).sort((a, b) => (a.id === assignedCourt.id ? -1 : 0) - (b.id === assignedCourt.id ? -1 : 0)), busy: futureBusy,
        hoursFor: d => dayHours(weekFor(venueSettings, venue.slug), d), peakCap: clubRegularRules?.peakCap ?? null,
        startsInFuture: () => true,
      })
    : null
  const regularBookable = regularPlan ? regularPlan.filter(p => p.court && !regularSkips.includes(p.date)) : []
  const regularBlocked = regularPlan ? regularPlan.filter(p => !p.court) : []

  const isPeak = isPeakTime(date, time)
  // A "fill my empty courts" offer covering this booking, if one is open. The
  // player pays whichever is cheaper, the offer or their membership discount.
  const offerAt = (court: Court | null | undefined, t: string | null) => {
    if (!venue || !date || !t || !duration || !court) return null
    const nowMs = Date.now()
    const o = bestOfferFor(offers, venue.slug, date, toMinutes(t), Math.round(duration * 60), nowMs)
    const tz = timezoneForVenueSlug(venue.slug)
    const last = lastMinutePercent(clubIdeas, venue.slug, venueClock(venue.slug, nowMs).date, venueInstant(date, `${t}:00`, tz).getTime(), nowMs)
    const lastWins = last != null && (!o || last > o.discount_percent)
    const percent = lastWins ? last : o?.discount_percent ?? null
    if (percent == null) return null
    const r = priceWithOffer(basePricePerHour(court as any, date, t, priceTests), duration, discount, percent)
    return r.offerApplied ? { offer: lastWins ? null : o, percent, lastMinute: lastWins, price: r.price } : null
  }
  const confirmOffer = offerAt(assignedCourt, time)
  const courtPrice = assignedCourt && date && time && duration ? (confirmOffer ? confirmOffer.price : computeCourtPrice(assignedCourt, date, time, duration, discount, priceTests)) : 0
  // Prices are the club's own until the player pays: the discount (their plan, or a deal) is shown, and taken off, on
  // the Check and pay step only. courtPrice is what is charged; listPrice is the club's price before any discount.
  const listPrice = assignedCourt && date && time && duration ? computeCourtPrice(assignedCourt, date, time, duration, 0, priceTests) : 0
  const saving = toCents(listPrice - courtPrice)
  const atPay = step === 'confirm' && confirmStage === 'pay'
  const shownPrice = atPay ? courtPrice : listPrice
  const discountLabel = confirmOffer
    ? `${confirmOffer.lastMinute ? 'Last-minute' : 'Deal'} · ${confirmOffer.percent}% off`
    : `${planOf(effectivePlans(plans, homeSlug), tier).name} member · ${Math.round(discount * 100)}% off`

  // Everyone the court is split with besides the booker: people picked from the
  // member list plus seats held open by link. Every price on this screen, and
  // the share each person is charged, is the court fee over this plus one.
  const seatCount = splitEnabled ? splitPlayers.length + inviteSeats : 0
  const seatsFull = splitPlayers.length + inviteSeats >= 3
  // The money for a regular, to the cent. Later weeks are split with the same friends only
  // when "every week" is chosen; the booker's slice of each week is their share of it.
  const everyWeekSplit = splitEnabled && splitPlayers.length > 0 && splitAllWeeks
  const laterPeople = everyWeekSplit ? splitPlayers.length + 1 : 1
  const laterCents = regularBookable.reduce((sum, p) => sum + bookerShareCents(computeCourtPrice(p.court as any, p.date, time, duration!, discount, priceTests), laterPeople), 0)
  const firstCents = seatCount > 0 ? bookerShareCents(courtPrice, seatCount + 1) : Math.round(courtPrice * 100)
  const prepayActive = prepay && prepayOn && regular && regularAllowed && regularBookable.length > 0
  const payNowCents = prepayActive ? firstCents + laterCents : firstCents
  // Gift credit at this club, worked out the same way the server holds it (lib/gift-cards giftToApply). Not for
  // paying every week of a regular up front.
  const giftLeft = venue ? giftBalance[venue.slug] ?? 0 : 0
  const giftOffered = giftLeft > 0 && !prepayActive
  const giftCents = giftOffered && useGift ? giftToApply(giftLeft, firstCents) : 0
  const giftCovers = giftCents > 0 && giftCents >= firstCents
  const toPayCents = payNowCents - giftCents
  const splitNames = splitPlayers.flatMap(id => (knownPlayers[id] ? [playerName(knownPlayers[id])] : []))
  const withText = joinNames([...splitNames, ...(inviteSeats > 0 ? [`${inviteSeats} invite link${inviteSeats === 1 ? '' : 's'}`] : [])])

  useEffect(() => {
    // Asked straight away (not only once splitting is switched on): it decides whether "First come, first serve" shows.
    if (invitesAvailable) return
    let cancelled = false
    fetch('/api/invites/available')
      .then(r => r.json())
      .then(body => { if (!cancelled && body?.available) setInvitesAvailable(true) })
      .catch(() => { /* stays hidden: the safe way for this to fail */ })
    return () => { cancelled = true }
  }, [invitesAvailable])

  // A club with one court never shows the court step, so going back steps over it.
  const stepBefore = (st: Step): Step => {
    let idx = STEPS.indexOf(st) - 1
    if (idx >= 0 && STEPS[idx] === 'court' && !courtChoiceRef.current) idx--
    return idx >= 0 ? STEPS[idx] : st
  }
  const goBack = () => { setStep(stepBefore(step)) }

  // Android/PWA hardware back button support: register each forward step
  // with browser history so the native back gesture steps back one at a
  // time instead of exiting the wizard entirely.
  // The step the flow opens on (it can start past the first ones) is not a step of its own: one Back leaves the page.
  const stepIndexRef = useRef<number | null>(null)
  useEffect(() => {
    const idx = STEPS.indexOf(step)
    if (stepIndexRef.current !== null && idx > stepIndexRef.current) {
      window.history.pushState({ ...(window.history.state || {}), padelStep: idx }, '')
    }
    stepIndexRef.current = idx
  }, [step])

  useEffect(() => {
    const onPopState = () => {
      // Back from something laid over this step (the notifications panel, a menu) lands on this same step: stay.
      const s = window.history.state?.padelStep
      if (typeof s === 'number' && stepIndexRef.current !== null && s >= stepIndexRef.current) return
      setStep(prev => stepBefore(prev))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const addHoursDecimal = (timeStr: string, hrs: number) => {
    const [h, m] = timeStr.split(':').map(Number)
    const totalMins = h * 60 + m + hrs * 60
    return `${String(Math.floor(totalMins / 60)).padStart(2, '0')}:${String(totalMins % 60).padStart(2, '0')}`
  }

  const handleConfirm = async () => {
    if (!time || !date || !userId || !duration) return
    setSubmitting(true)
    const sb = supabase
    const endTime = addHoursDecimal(time, duration)

    // The owner may have switched this club off while this screen was open. Ask again right now, so a booking is never made in a
    // club that has stopped taking them (the database refuses it too, for anything that gets past this).
    if (venue) {
      const { data: live } = await (sb as any).from('venue_settings').select('is_open_for_booking').eq('venue_slug', venue.slug).maybeSingle()
      if (live && live.is_open_for_booking === false) {
        toast.error(closedLine(venue.name)); setStep('venue'); setSubmitting(false)
        return
      }
    }

    // The screen may have been left open while the time went by. A game that has already started can't be booked.
    if (venue && venueInstant(date, `${time.slice(0, 5)}:00`, timezoneForVenueSlug(venue.slug)).getTime() <= Date.now()) {
      toast.error('That time has already started. Pick a later time.'); setTime(null); setStep('time'); setSubmitting(false)
      return
    }

    // Try every court that looked free, not just the one named on the confirm
    // screen. Nobody picked that court -- it was assigned -- so if someone
    // else took it while this screen was open, the next identical court is a
    // better answer than an error telling the member to start again.
    // A court the player picked is the only one tried: booking them onto a different court than the one they chose would be
    // a surprise, so if it has just gone they are sent back to choose again.
    const pickedName = pickedCourtId ? selectableCourts.find(c => c.id === pickedCourtId)?.name ?? 'That court' : null
    const candidates = pickedCourtId ? freeCourtsAt(time).filter(c => c.id === pickedCourtId) : freeCourtsAt(time)
    if (pickedCourtId && candidates.length === 0) {
      toast.error(`${pickedName} has just gone — pick another.`)
      setPickedCourtId(null); setStep('court'); setSubmitting(false)
      return
    }
    let bookingData: any = null
    let error: any = null
    for (const candidate of candidates) {
      const offerHere = offerAt(candidate, time)
      const attempt = await sb.from('bookings').insert({
        user_id: userId,
        court_id: candidate.id,
        date,
        start_time: time + ':00',
        end_time: endTime + ':00',
        duration_minutes: duration * 60,
        status: 'confirmed',
        price_nzd: parseFloat((offerHere ? offerHere.price : computeCourtPrice(candidate, date, time, duration, discount, priceTests)).toFixed(2)),
        discount_applied: offerHere ? 0 : discount,
        payment_method: 'card',
        // Only sent when an offer applies, so booking works the same before offers are switched on.
        ...(offerHere?.offer ? { offer_id: offerHere.offer.id } : {}),
      }).select().single()
      if (!attempt.error) { bookingData = attempt.data; break }
      error = attempt.error
      // Anything but "that slot just went" is a real failure -- don't retry
      // the same problem against every court in the venue.
      if (attempt.error.code !== '23505' && attempt.error.code !== '23P01') break
    }

    const court = bookingData ? candidates.find(c => c.id === bookingData.court_id) ?? null : null

    if (!bookingData) {
      toast.error(
        !error ? 'That time has just gone — pick another.'
        : error.code === '23505' || error.code === '23P01'
          ? (pickedCourtId ? `${pickedName} has just gone — pick another.` : 'Every court at that time has just gone — pick another.')
        : /isn't taking bookings/i.test(String(error.message)) ? closedLine(venue?.name ?? 'This club')
        : error.message
      )
      setSubmitting(false)
      return
    }

    // Invite seats first, and before anything is announced. If they can't be
    // saved the booking is released on the spot, with nobody notified and no
    // open match published -- the alternative is a booker charged a bigger share
    // than they were shown, for seats that don't exist.
    const inviteCount = splitEnabled ? inviteSeats : 0
    if (inviteCount > 0) {
      const inviteRes = await fetch('/api/invites/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId: bookingData.id, count: inviteCount, totalSeats: splitPlayers.length + inviteCount + 1 }),
      }).catch(() => null)
      if (!inviteRes || !inviteRes.ok) {
        const failure = inviteRes ? await inviteRes.json().catch(() => ({})) : {}
        await fetch('/api/cancel-booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookingId: bookingData.id }),
        }).catch(() => null)
        toast.error(failure?.error ?? 'Could not create your invite links, so nothing was booked. Please try again.')
        setSubmitting(false)
        return
      }
    }

    if (makePublic && bookingData) {
      // Every level is stored as 0-7, as the "All levels" option always was.
      const { min, max } = openToAll ? { min: 0, max: 7 } : levelRange
      const { data: newMatch, error: matchError } = await sb.from('open_matches').insert({
        booking_id: bookingData.id,
        organizer_id: userId,
        venue_slug: venue?.slug ?? 'auckland-albany',
        court_id: bookingData.court_id,
        date,
        start_time: time + ':00',
        end_time: endTime + ':00',
        visibility: 'public',
        match_type: matchType,
        skill_min: min,
        skill_max: max,
        spots_total: 4,
        notes: matchNotes || null,
      }).select().single()

      if (newMatch) {
        const { error: seatError } = await sb.from('open_match_players').insert({
          match_id: newMatch.id,
          player_id: userId,
          status: 'accepted',
        })
        if (seatError) console.error('Could not add the organiser to their own open play game', seatError)
      } else {
        // The game never reached the Open play list. Release the booking on the spot and say why, rather than taking
        // payment for an Open play game nobody can see (the same rule as invite seats above).
        console.error('Could not list the booking on Open play', matchError)
        await fetch('/api/cancel-booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookingId: bookingData.id }),
        }).catch(() => null)
        toast.error(`We could not list your game on Open play, so nothing was booked${matchError?.message ? ` (${matchError.message})` : ''}. Please try again.`, { duration: 8000 })
        setSubmitting(false)
        return
      }
    }

    if (splitEnabled && splitPlayers.length > 0 && bookingData) {
      const splitAmount = friendShareCents(courtPrice, splitPlayers.length + inviteCount + 1) / 100
      for (const pid of splitPlayers) {
        const { error: splitError } = await sb.from('booking_splits').insert({
          booking_id: bookingData.id,
          invited_by: userId,
          user_id: pid,
          amount_nzd: splitAmount,
          status: 'pending',
        })
        if (splitError) console.error('Failed to create booking split for', pid, splitError)
        // Friends are asked to pay by the server once this booking is paid (stripe webhook / gift credit), not here:
        // asking now told them about a game that might never happen if the payment page is left.
      }
    }

    // Booked from a game chat's "Same time next week?": tell that chat, so everyone else gets Pay my share there.
    const rematchParam = searchParams.get('rematch')
    if (rematchParam && bookingData) {
      await fetch('/api/chat/rematch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageId: rematchParam, bookingId: bookingData.id }) }).catch(() => null)
    }

    // Weekly regular: book the later weeks around this one. This week is already
    // held, so if it can't be set up we still carry on to pay for this week.
    let regularIdMade: string | null = null
    if (regular && regularAllowed && regularPlan) {
      try {
        const regRes = await fetch('/api/regulars', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firstBookingId: bookingData.id, weeks: regularWeeks, skipDates: regularSkips, ...(everyWeekSplit ? { splitPlayerIds: splitPlayers } : {}) }),
        })
        const reg = await regRes.json().catch(() => ({}))
        if (!regRes.ok) toast.error((reg.error ?? 'We could not set up your regular.') + ' This week is still booked.')
        else if (!reg.regularId) toast.error('None of the later weeks could be booked, so this is a one-off booking.')
        else regularIdMade = reg.regularId
      } catch {
        toast.error('We could not set up your regular. This week is still booked.')
      }
    }

    // Every week paid now: one payment for this week and the held weeks after it. If it
    // can't be opened this week is still paid the usual way, so nothing is left unpaid.
    if (prepayActive && regularIdMade) {
      const payRes = await fetch('/api/regulars/pay-all', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ regularId: regularIdMade }),
      }).catch(() => null)
      const pay = payRes ? await payRes.json().catch(() => ({})) : {}
      if (payRes?.ok && pay.url) { window.location.href = pay.url; setSubmitting(false); return }
      toast.error((pay.error ?? 'We could not open the payment for every week.') + ' You can pay this week now, and the others from My bookings.')
    }

    const res = await fetch('/api/create-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId: bookingData.id,
        courtName: court ? `${court.name} — ${court.type}` : 'Court',
        date: formatDate(date),
        time: time + ' — ' + endTime,
        useGift: giftCents > 0,
        // create-checkout derives the actual split count itself from the
        // booking_splits rows just inserted above -- it doesn't trust a
        // client-supplied number (previously it did, keyed off `makePublic`
        // of all things, which had nothing to do with bill-splitting and
        // let anyone get charged a quarter price with no one ever billed
        // the rest).
      }),
    })
    const { url, error: stripeError } = await res.json()
    if (stripeError) {
      toast.error(stripeError)
    } else {
      window.location.href = url
    }
    setSubmitting(false)
  }

  const regionVenues = region ? LIVE_VENUES.filter(v => v.region === region) : []
  const countryFilteredRegions = country ? REGIONS.filter(r => COUNTRIES.find(c => c.name === country)?.regions.includes(r)) : REGIONS



  // A member who never saw the venue picker walks four screens, not seven, so
  // the progress bar and back arrow should show that rather than the full path
  // somebody choosing a new venue takes.
  const skippedVenuePicker = step !== 'country' && step !== 'region' && step !== 'venue'
  const visibleSteps: Step[] = skippedVenuePicker && venue === homeVenue && homeVenue !== null
    ? ['date', 'duration', 'time', 'confirm']
    : STEPS

  const stepMeta: Record<Step, { title: string; subtitle?: string }> = {
    country:  { title: 'Where are you based?' },
    region:   { title: 'Choose a city', subtitle: country ?? '' },
    venue:    { title: 'Choose a venue', subtitle: region ?? '' },
    date:     { title: 'When?', subtitle: venue?.name ?? '' },
    duration: { title: 'How long?', subtitle: date ? formatDate(date) : '' },
    time:     { title: 'What time?', subtitle: duration ? durationLabel(duration) : '' },
    court:    { title: 'Which court?', subtitle: 'Optional. Leave it on Any court and we pick one for you.' },
    confirm:  { title: 'Confirm booking', subtitle: date ? formatDate(date) : '' },
  }

  if (nearOpen) {
    const courtCounts: Record<string, number> = {}
    for (const c of courts) { const slug = (c as any).venue_slug as string; courtCounts[slug] = (courtCounts[slug] ?? 0) + 1 }
    return (
      <div className="w-full">
      {header}
      <NearMe venues={LIVE_VENUES} courtCounts={courtCounts} settings={venueSettings} offers={offers} homeSlug={homeSlug}
        onClose={() => setNearOpen(false)}
        onFallback={() => { setNearOpen(false); setVenue(null); setDate(null); setTime(null); setStep(whereStart()) }}
        onPick={v => {
          setCountry(COUNTRIES.find(c => c.regions.includes(v.region))?.name ?? null); setRegion(v.region); setVenue(v)
          setDate(null); setCourtTypeFilter(null); setTime(null); setStep('date'); setNearOpen(false); playSelectionSound()
        }} />
      </div>
    )
  }

  // ---------------------------------------------------------------- the prompt flow
  // One question at a time, read straight down. Answered questions fold into a one-line card with
  // a Change link; the open question sits under them with its choices; what is still to come is
  // shown dimmed so nobody wonders how long it takes.
  const venueCountry = venue ? COUNTRIES.find(c => c.regions.includes(venue.region)) ?? null : null
  const askRegular = regularAllowed && !!assignedCourt && !!date && !!time
  type Group = 'where' | 'date' | 'duration' | 'time' | 'court' | 'players' | 'regular' | 'pay'
  const groupOf = (st: Step): Group => (st === 'country' || st === 'region' || st === 'venue' ? 'where' : st === 'confirm' ? (confirmStage === 'players' ? 'players' : confirmStage === 'regular' ? 'regular' : 'pay') : st)
  const venuePickerSkipped = venue === homeVenue && homeVenue !== null && visibleSteps[0] === 'date'
  // Until a club is picked we can't know whether it has a court choice or weekly regulars, so both are counted: the
  // "Question 3 of 8" total can then only go down once the club is known, never jump up part way through.
  const clubKnown = !!venue
  const groups: Group[] = [...(venuePickerSkipped ? [] : ['where' as Group]), 'date', 'duration', 'time', ...(courtChoice || !clubKnown ? ['court' as Group] : []), 'players', ...(regularAllowed || (!clubKnown && regularsOn) ? ['regular' as Group] : []), 'pay']
  const groupNow = groupOf(step)
  const groupLabel: Record<Group, string> = { where: 'Where are you playing?', date: 'When?', duration: 'How long?', time: 'What time?', court: 'Which court?', players: 'Anyone playing with you?', regular: 'Same time every week?', pay: 'Check and pay' }
  const done = (g: Group) => groups.indexOf(g) < groups.indexOf(groupNow)
  const endTimeNow = time && duration ? addHoursDecimal(time, duration) : ''
  const flagImg = (name?: string | null) => { const f = COUNTRIES.find(c => c.name === name)?.flag; return f ? <Image src={f} alt={name ?? ''} width={28} height={19} unoptimized style={{ width: 28, height: 19, objectFit: 'cover', borderRadius: 3, boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }} /> : null }
  const doneRow = (key: string, label: string, value: React.ReactNode, onChange: () => void, lead?: React.ReactNode, trailing?: React.ReactNode) => (
    <div key={key} className="flex items-center gap-3.5 rounded-[20px] px-4 py-3.5" data-testid={`answered-${key}`} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
      {lead ?? <span className="flex items-center justify-center rounded-full shrink-0 text-[13px] font-extrabold" style={{ width: 26, height: 26, background: 'var(--brand-green-muted, var(--brand-primary-muted))', color: 'var(--brand-green, var(--brand-primary-text))' }} aria-hidden>✓</span>}
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', color: 'var(--label-blue)' }}>{label}</div>
        <div className="text-[15px] font-bold sm:truncate" style={{ color: 'var(--text-primary)' }}>{value}</div>
      </div>
      {trailing}
      <button type="button" onClick={onChange} className="text-[13px] font-bold shrink-0" style={{ color: 'var(--link-change)' }} aria-label={`Change ${label}`}>Change</button>
    </div>
  )
  const changeWhere = () => { setDate(null); setTime(null); setStep(whereStart()); playBackSound() }
  const answeredRows: React.ReactNode[] = []
  if (!venuePickerSkipped && venue && done('where') && step !== 'confirm') answeredRows.push(doneRow('where', 'Where', <>{venue.name} · {venue.region}</>, changeWhere, flagImg(venueCountry?.name) ?? undefined))
  if (step !== 'confirm' && date && done('date')) answeredRows.push(doneRow('date', 'When', formatDate(date), () => { setStep('date'); playBackSound() }))
  if (step !== 'confirm' && duration && done('duration')) answeredRows.push(doneRow('duration', 'How long', durationLabel(duration), () => { setStep('duration'); playBackSound() }))
  if (step !== 'confirm' && time && done('time')) answeredRows.push(doneRow('time', 'What time', fmtClockRange(time, endTimeNow), () => { setStep('time'); playBackSound() }))
  // On the confirm screen the answers fold into one ticket: the court, the time, who is playing and what you pay.
  if (step === 'confirm' && assignedCourt && date && time) {
    const playersDone = done('players')
    const regularDone = !!askRegular && done('regular')
    const yourShare = seatCount > 0 ? bookerShareCents(shownPrice, seatCount + 1) / 100 : shownPrice
    const friendWords = [...splitNames, ...(inviteSeats > 0 ? [`${inviteSeats} invite link${inviteSeats === 1 ? '' : 's'}`] : [])]
    answeredRows.push(
      <BookingTicket key="ticket" courtName={assignedCourt.name} dateLabel={formatDate(date)} time={fmtClock(time)} endTime={fmtUntil(time, endTimeNow)} lengthLabel={durationLabel(duration!)}
        venueName={venue?.name ?? ''} you={profile?.full_name ?? 'You'} friends={splitNames}
        who={playersDone ? (seatCount > 0 ? `You + ${friendWords.join(', ') || `${seatCount} other${seatCount === 1 ? '' : 's'}`}` : 'Just you') : undefined}
        weekly={regularDone ? (regular && date ? `Every ${weekdayPlural(date).slice(0, -1)} for ${regularWeeks} weeks${prepayActive ? ', all paid now' : ''}` : 'Just this once') : undefined}
        priceLabel={playersDone && seatCount > 0 ? 'You pay' : 'Price'} price={formatPrice(playersDone ? yourShare : courtPrice, currency)}
        courtTotal={playersDone && seatCount > 0 ? formatPrice(shownPrice, currency) : undefined}
        courtPicked={!!pickedCourt} onChangeCourt={courtChoice ? () => { setStep('court'); playBackSound() } : undefined}
        onEdit={() => { setStep('time'); playBackSound() }} onChangeVenue={changeWhere}
        onChangePlayers={() => { setConfirmStage('players'); playBackSound() }} onChangeWeekly={() => { setConfirmStage('regular'); playBackSound() }} />,
    )
    if (venue) {
      const tz = timezoneForVenueSlug(venue.slug)
      const lines = bookingRuleLines(rules[venue.slug] ?? DEFAULT_RULE, venueInstant(date, `${time.slice(0, 5)}:00`, tz).getTime(), Date.now(), tz)
      answeredRows.push(
        <div key="cancel-rule" data-testid="cancel-rule" className="rounded-[20px] p-4 flex items-start gap-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <span aria-hidden className="inline-flex items-center justify-center rounded-full text-sm font-black shrink-0" style={{ width: 28, height: 28, background: 'var(--brand-green-muted)', color: 'var(--brand-green)' }}>✓</span>
          <span className="min-w-0">
            <span className="block text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{lines.title}</span>
            <span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{lines.note}</span>
          </span>
        </div>,
      )
    }
  }
  const promptNo = groups.indexOf(groupNow) + 1

  // The open question's card. `back` is only for moving between the three Where screens.
  const askCard = (children: React.ReactNode, o: { title: string; subtitle?: string; back?: boolean } = { title: groupLabel[groupNow] }) => (
    <div className="rounded-[20px] p-5 sm:p-6 animate-fade-in" data-testid="open-question" data-panel-end style={{ background: 'var(--bg-surface)', border: '1.5px solid var(--brand-primary)', boxShadow: '0 0 0 4px var(--brand-primary-muted)' }}>
      <div className="flex items-start gap-3 mb-4">
        {o.back && (
          <button onClick={() => { goBack(); playBackSound() }} aria-label="Back"
            className="w-9 h-9 rounded-full flex items-center justify-center transition-all shrink-0"
            style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
        )}
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', color: 'var(--brand-primary-text)' }}>Question {promptNo} of {groups.length}</div>
          <h2 className="text-xl font-extrabold mt-0.5" style={{ color: 'var(--text-primary)' }}>{o.title}</h2>
          {o.subtitle && <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{o.subtitle}</div>}
        </div>
      </div>
      {children}
    </div>
  )
  const whereBack = step !== visibleSteps[0]

  return (
    <div className="book-bright w-full" data-testid="book-column">
      {header}
      <SidePanelLayout panel={
        <div className="hidden lg:flex flex-col gap-4">
          <PanelCard title="Your booking" testId="booking-summary">
            <PanelRow label="Club" value={venue?.name ?? 'Not chosen yet'} />
            <PanelRow label="Day" value={date ? formatDate(date) : '–'} />
            {/* 60 minutes is only a starting choice: show it once the player has got to the length question. */}
            <PanelRow label="Length" value={duration && visibleSteps.indexOf(step) >= visibleSteps.indexOf('duration') ? durationLabel(duration) : '–'} />
            <PanelRow label="Time" value={time ? fmtClockRange(time, endTimeNow) : '–'} />
            <PanelRow label="Court" value={assignedCourt?.name ?? '–'} />
            <div className="pt-2.5 mt-1 flex justify-between items-baseline" style={{ borderTop: '1px solid var(--border)' }}>
              <span className="text-[14px] font-bold" style={{ color: 'var(--text-muted)' }}>Court price</span>
              <span className="text-[22px] font-black" data-testid="booking-summary-price" style={{ color: 'var(--text-primary)' }}>{shownPrice ? formatPrice(shownPrice, currency) : '–'}</span>
            </div>
          </PanelCard>
          <PanelCard title="Good to know">
            <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>On the last step you can add friends, and everyone pays their own share. Got a spot nobody&apos;s taken yet? Share an invite link and whoever you send it to can grab it.</p>
          </PanelCard>
        </div>
      }>

      {/* Progress bar: one segment for every question this booking will ask. */}
      <div className="flex gap-1.5 mb-5">
        {groups.map(g => (
          <div key={g} className="h-1 flex-1 rounded-full transition-all"
            style={{ background: groups.indexOf(g) <= groups.indexOf(groupNow) ? 'var(--brand-primary)' : 'rgba(128,128,128,0.35)' }} />
        ))}
      </div>

      <div className="flex flex-col gap-4" data-panel-anchor>
      {answeredRows}
      {step !== 'confirm' && askCard(<>

      {step === 'country' && (
        <>
        <div className="lg:hidden grid grid-cols-2 gap-2.5 animate-fade-in" data-testid="country-grid">
          {LIVE_COUNTRIES.map(c => (
            <button key={c.name}
              onClick={() => { setCountry(c.name); setRegion(null); setVenue(null); setDate(null); setDuration(null); setTime(null); setStep('region'); playSelectionSound() }}
              className="rounded-2xl lg:rounded-[20px] p-3 lg:p-5 transition-all flex flex-col items-start justify-between lg:justify-start lg:items-center gap-2 lg:gap-3 text-left lg:text-center min-h-[112px] lg:min-h-[180px] bg-[var(--bg-base)] lg:bg-[var(--bg-surface)]"
              style={{ border: '1px solid var(--border)', position: 'relative' }}
              onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--brand-primary)')}
              onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border)')}
            >
              <div className="flex lg:justify-center lg:w-full">
                <Image src={c.flag} alt={c.name} width={80} height={53} unoptimized className="w-[46px] h-[31px] lg:w-20 lg:h-[53px]" style={{ objectFit: 'cover', borderRadius: 6, boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }} />
              </div>
              <div className="min-w-0 w-full">
              <div className="text-[15.5px] lg:text-lg font-bold lg:text-center" style={{ color: 'var(--text-primary)' }}>{c.name}</div>
              {/* A country whose clubs are listed but whose courts aren't in
                  the database yet counted them honestly and read "0 courts",
                  which lands as an error rather than as a club still being
                  set up. The venue step already phrases that case as "Courts
                  coming soon"; these two now agree with it. */}
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {(() => {
                  const cities = c.regions.filter(r => REGIONS.includes(r)).length
                  const venueCount = LIVE_VENUES.filter(v => c.regions.includes(v.region)).length
                  const courtCount = courts.filter(ct => LIVE_VENUES.some(v => c.regions.includes(v.region) && v.slug === (ct as any).venue_slug)).length
                  // Phone: the court count in lime first, then cities and venues, so four tiles fit one small screen.
                  // Desktop: two centred lines, as before.
                  return <>
                    <div className="lg:hidden">
                      <div className="text-[11.5px] font-extrabold mb-0.5" style={{ color: courtCount > 0 ? 'var(--label-blue)' : 'var(--busy-amber)' }}>{courtCount > 0 ? `${courtCount} courts` : 'courts coming soon'}</div>
                      <div className="text-[11px]">{cities} cities · {venueCount} venues</div>
                    </div>
                    <div className="hidden lg:block text-center">
                      <span className="block">{cities} cities</span>
                      <span className="block">{venueCount} venues · {courtCount > 0 ? `${courtCount} courts` : 'courts coming soon'}</span>
                    </div>
                  </>
                })()}
              </div>
              </div>
            </button>
          ))}
            <div className="rounded-2xl lg:rounded-[20px] p-3 lg:p-5 flex flex-col items-center justify-center lg:justify-start gap-1.5 lg:gap-3 min-h-[112px] lg:min-h-[180px] bg-[var(--bg-base)] lg:bg-[var(--bg-surface)]"
              style={{ border: '1px dashed var(--border)', position: 'relative', cursor: 'default' }}>
              <div className="text-[26px] lg:text-4xl leading-none"><Glyph name="globe" /></div>
              <div className="text-sm lg:text-lg font-bold text-center" style={{ color: 'var(--text-muted)' }}>New country</div>
              <div className="text-xs text-center px-2 py-1 rounded-full font-semibold" style={{ background: 'var(--amber-muted)', color: 'var(--busy-amber)' }}>Coming soon</div>
              
            </div>  
        </div>
        {/* Computer: one country per row, the court count as the headline, in a narrower column. */}
        <div className="hidden lg:flex flex-col gap-3 animate-fade-in" data-testid="country-rows">
          {LIVE_COUNTRIES.map(c => {
            const cities = c.regions.filter(r => REGIONS.includes(r)).length
            const venueCount = LIVE_VENUES.filter(v => c.regions.includes(v.region)).length
            const courtCount = courts.filter(ct => LIVE_VENUES.some(v => c.regions.includes(v.region) && v.slug === (ct as any).venue_slug)).length
            const chip = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-bold'
            return (
              <button key={c.name} data-testid={`country-row-${c.name}`}
                onClick={() => { setCountry(c.name); setRegion(null); setVenue(null); setDate(null); setDuration(null); setTime(null); setStep('region'); playSelectionSound() }}
                className="flex items-center gap-4 rounded-[20px] px-[18px] py-3.5 text-left transition-all bg-[var(--bg-surface)]"
                style={{ border: '1px solid var(--border)' }}
                onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--brand-primary)')}
                onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border)')}>
                <Image src={c.flag} alt="" width={64} height={43} unoptimized className="shrink-0" style={{ width: 64, height: 43, objectFit: 'cover', borderRadius: 6, boxShadow: '0 2px 8px rgba(0,0,0,0.3)' }} />
                <div className="min-w-0 flex-1">
                  <div className="text-[19px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{c.name}</div>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    <span className={chip} style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/></svg>
                      {cities} cities
                    </span>
                    <span className={chip} style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>{venueCount} venues</span>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {courtCount > 0 ? (
                    <>
                      <div className="text-[34px] font-black leading-none" style={{ color: 'var(--text-primary)' }}>{courtCount}</div>
                      <div className="text-[13px] font-extrabold mt-0.5" style={{ color: 'var(--label-blue)' }}>courts</div>
                    </>
                  ) : <div className="text-[13px] font-extrabold" style={{ color: 'var(--busy-amber)' }}>Courts coming soon</div>}
                </div>
                <span className="text-[22px] shrink-0" aria-hidden style={{ color: 'var(--text-subtle)' }}>›</span>
              </button>
            )
          })}
          <div className="flex items-center justify-center gap-3 rounded-[20px] px-4 py-3 bg-[var(--bg-surface)]" style={{ border: '1px dashed var(--border)', cursor: 'default' }}>
            <span className="text-[22px] leading-none" aria-hidden><Glyph name="globe" /></span>
            <span className="text-[15px] font-bold" style={{ color: 'var(--text-muted)' }}>New country</span>
            <span className="text-xs px-2.5 py-1 rounded-full font-semibold" style={{ background: 'var(--amber-muted)', color: 'var(--busy-amber)' }}>Coming soon</span>
          </div>
        </div>
        </>
      )}
      {step === 'region' && (
        <div className="grid gap-3 lg:grid-cols-2 animate-fade-in" data-testid="city-grid">
          {(country === area.country ? citiesFirst : (x: string[]) => x)([...countryFilteredRegions, ...Array.from(new Set(SOON_VENUES.filter(v => !countryFilteredRegions.includes(v.region) && (!country || COUNTRIES.find(c => c.name === country)?.regions.includes(v.region))).map(v => v.region)))], area).map(r => {
            const yours = country === area.country && r === area.city
            const far = country === area.country && !yours ? cityKm(r, area) : null
            const whereLine = (base: string) => yours ? `Near you · ${base}` : far != null ? `${far.toLocaleString('en-NZ')} km away · ${base}` : base
            if (!countryFilteredRegions.includes(r)) {
              const soon = SOON_VENUES.filter(v => v.region === r).length
              return <BookRow key={r} testid={`city-${r}`} label={soon === 1 ? 'CLUB' : 'CLUBS'} value={soon} eyebrow={country && country !== area.country ? country : undefined} title={r} sub={whereLine('Coming soon')} muted you={yours} chip={yours ? { text: 'YOUR CITY', kind: 'lime' } : undefined}
                onClick={() => { setRegion(r); setVenue(null); setDate(null); setDuration(null); setTime(null); setStep('venue'); playSelectionSound() }} />
            }
            const venues = LIVE_VENUES.filter(v => v.region === r)
            const totalCourts = courts.filter(ct => venues.some(v => v.slug === (ct as any).venue_slug)).length
            return (
              <BookRow key={r} testid={`city-${r}`} label={venues.length === 1 ? 'VENUE' : 'VENUES'} value={venues.length} eyebrow={country && country !== area.country ? country : undefined} title={r}
                sub={whereLine(totalCourts > 0 ? `${totalCourts} ${totalCourts === 1 ? 'court' : 'courts'}` : 'Courts coming soon')} muted={totalCourts === 0} you={yours} chip={yours ? { text: 'YOUR CITY', kind: 'lime' } : undefined}
                onClick={() => { setRegion(r); setVenue(null); setDate(null); setDuration(null); setTime(null); setStep('venue'); playSelectionSound() }} />
            )
          })}
        </div>
      )}
      {step === 'region' && country && LIVE_COUNTRIES.length > 1 && (
        <button type="button" onClick={() => { setCountry(null); setRegion(null); setStep('country'); playBackSound() }} data-testid="other-country"
          className="w-full text-center text-[13.5px] font-extrabold mt-3 min-h-[40px]" style={{ color: 'var(--brand-primary-text)' }}>Playing in another country? Change</button>
      )}

      {/* STEP: Venue */}
      {step === 'venue' && (
        <div className="grid gap-3 lg:grid-cols-2 animate-fade-in" data-testid="venue-grid">
          {regionVenues.map(v => {
            // A club with no courts is "coming soon". A club that has courts but whose owner has switched booking off says so plainly.
            const courtsHere = courts.filter(c => (c as any).venue_slug === v.slug).length
            const switchedOff = courtsHere > 0 && !isOpenForBooking(venueSettings, v.slug)
            const realCourtCount = switchedOff ? 0 : courtsHere
            return (
              <BookRow key={v.slug} testid={`venue-${v.slug}`} label={realCourtCount === 1 ? 'COURT' : 'COURTS'} value={realCourtCount > 0 ? realCourtCount : '–'} muted={realCourtCount === 0} dim={realCourtCount === 0}
                eyebrow={v.region} title={v.name} sub={switchedOff ? CLOSED_SHORT : realCourtCount === 0 ? 'Courts coming soon' : v.address.split(',').slice(0, 2).join(',')}
                chip={v.slug === homeSlug ? { text: 'Your club', kind: 'lime' } : undefined}
                onClick={() => {
                  if (switchedOff) { toast.error(closedLine(v.name)); return }
                  if (realCourtCount === 0) { toast.error(`${v.name} doesn't have any courts set up yet.`); return }
                  setVenue(v); setDate(null); setCourtTypeFilter(null); setTime(null); setStep('date'); playSelectionSound()
                }} />
            )
          })}
        </div>
      )}
      {step === 'venue' && <ComingSoonClubs clubs={soonFor(region)} waits={myClubWaits} />}

      {/* Find a club near me: once, at the bottom of the city screen. By then the country is known and it is only the area they are unsure of. Members with a home club skip these screens and get the Travelling card on the date step instead. */}
      {step === 'region' && (
        <div className="mt-4" data-testid="near-me-card">
          <button type="button" data-testid="near-me-button" onClick={() => setNearOpen(true)} className="w-full flex items-center gap-2.5 rounded-2xl px-4 py-3.5 text-left"
            style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>
            <PinIcon size={16} /><span className="text-[15px] font-extrabold">Find a club near me</span>
            <span className="ml-auto text-[12px] font-semibold" style={{ color: 'var(--text-muted)' }}>within 25 km</span>
          </button>
        </div>
      )}

      {/* STEP: Date. The venue rides along as a header you can change rather
          than three screens of picking it again — onboarding already stored
          it. Date, length and time stay separate screens: one question at a
          time is what makes the flow feel like it's guiding you. */}
      {step === 'date' && (
        <div className="animate-fade-in">
          <div className="lg:grid lg:grid-cols-2 lg:gap-4 lg:mb-5 lg:[&>*]:mb-0 lg:[&>*:only-child]:col-span-2">
          {/* Travelling: one quiet line (booking at your own club is what this screen is for), and only when there is
              another club to go to. */}
          {homeVenue && venue?.slug === homeVenue.slug && LIVE_VENUES.length > 1 && (
            <button type="button" onClick={() => setNearOpen(true)} data-testid="travelling-card"
              className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 mb-4 text-left text-[13px]"
              style={{ background: 'transparent', border: '1px dashed var(--border)', color: 'var(--text-muted)' }}>
              <PinIcon size={16} /><span className="min-w-0 flex-1"><b style={{ color: 'var(--text-primary)' }}>Travelling?</b> Book at a club near you</span>
              <span className="font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>›</span>
            </button>
          )}
          {/* The club is already shown in the Where row above; only when that row is skipped (a member opening on their home club) does it need its own line here. */}
          {venuePickerSkipped && (
            <button
              onClick={() => { setDate(null); setTime(null); setStep(whereStart()); playBackSound() }}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 mb-5 text-left"
              style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--brand-primary-text)', flexShrink: 0 }}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              <span className="min-w-0">
                <span className="block text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>{venue?.name}</span>
                <span className="block text-[11px]" style={{ color: 'var(--text-subtle)' }}>{venue?.region}</span>
              </span>
              <span className="ml-auto text-xs font-bold shrink-0" style={{ color: 'var(--link-change)' }}>Change</span>
            </button>
          )}
          </div>

          <div className="grid grid-cols-4 lg:grid-cols-7 gap-2 lg:gap-4" data-testid="date-grid">
            {dates.map(d => {
              const { day, num, month } = dateLabel(d)
              const busy = busynessLabel(dateBusyness[d])
              return (
                <button key={d}
                  onClick={() => { setDate(d); setTime(null); setStep('duration'); playSelectionSound() }}
                  className="rounded-xl p-3 text-center transition-all"
                  data-testid="date-tile" data-date={d}
                  data-picked={date === d ? 'yes' : undefined}
                  style={date === d ? PICKED : { background: 'var(--bg-surface)', border: '1px solid var(--border)' }}
                  onMouseEnter={e => { if (date !== d) e.currentTarget.style.borderColor = 'var(--brand-primary)' }}
                  onMouseLeave={e => { if (date !== d) e.currentTarget.style.borderColor = 'var(--border)' }}
                >
                  <div className="text-[11px] font-bold" style={{ color: date === d ? 'var(--today-block-fg)' : 'var(--text-primary)' }}>{day}</div>
                  <div className="date-num mx-auto my-1 flex items-center justify-center text-[19px] font-extrabold" data-testid="date-num" data-picked={date === d ? 'yes' : undefined}>{num}</div>
                  <div className="text-[11px] font-semibold" style={{ color: date === d ? 'var(--today-block-fg)' : 'var(--text-primary)' }}>{month}</div>
                  {busy && (
                    <div className="flex items-center justify-center gap-1 mt-1.5">
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: busy.color }} />
                      <span className="text-[9px] font-semibold" style={{ color: busy.color }}>{busy.text}</span>
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* STEP: Duration — and, where the venue's courts actually differ, which
          kind. The court itself is still assigned from what's free. */}
      {step === 'duration' && (
        <div className="animate-fade-in">
          <div className="grid gap-3 lg:grid-cols-2" data-testid="length-grid">
            {DURATIONS.map(d => (
              <BookRow key={d.value} testid="length-dial" extra={{ 'data-minutes': d.value * 60 }} label="MIN" value={d.value * 60} title={`${d.value * 60} min`} price={fromPrice(d.value) ?? undefined} priceBig
                picked={duration === d.value} onClick={() => {
                  setDuration(d.value); playSelectionSound()
                  // Came from a free time on the club's page: take it straight to the next question if it is still free for this long.
                  const at = wantedAt.current; wantedAt.current = null
                  const loaded = selectableCourts.length > 0 && selectableCourts.every(c => busyByCourt[c.id])
                  if (at && loaded && freeCourtsAt(at, d.value).length > 0) { setTime(at); setStep(courtChoice ? 'court' : 'confirm'); return }
                  if (at) toast(`${fmtClock(at)} isn't free for ${durationLabel(d.value).toLowerCase()}. Pick another time.`)
                  setTime(null); setStep('time')
                }} />
            ))}
          </div>

          {courtTypes.length > 1 && (
            <>
              <div className="text-[11px] font-bold uppercase tracking-wide mb-2 mt-5" style={{ color: 'var(--text-subtle)' }}>Court type</div>
              <div className="flex flex-wrap gap-1.5">
                {[null, ...courtTypes].map(t => (
                  <button key={t ?? 'any'}
                    onClick={() => { setCourtTypeFilter(t); setTime(null); playSelectionSound() }}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold transition-all"
                    style={{
                      background: courtTypeFilter === t ? 'var(--brand-primary-muted)' : 'var(--bg-surface)',
                      border: `1px solid ${courtTypeFilter === t ? 'var(--brand-primary)' : 'var(--border)'}`,
                      color: courtTypeFilter === t ? 'var(--brand-primary-text)' : 'var(--text-muted)',
                    }}>
                    {t ?? 'Any court'}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* STEP: Time */}
      {step === 'time' && (
        <div className="animate-fade-in">
          <div className="flex items-center gap-4 mb-3">
            <div className="flex items-center gap-1.5 text-xs">
              <div className="w-2 h-2 rounded-full" style={{ background: 'var(--brand-accent)' }} />
              <span style={{ color: 'var(--text-subtle)' }}>Peak (eve + weekends)</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <div className="w-2 h-2 rounded-full" style={{ background: 'var(--go-text)' }} />
              <span style={{ color: 'var(--text-subtle)' }}>Off-peak</span>
            </div>
          </div>
          {venue && date && offers.some(o => o.venue_slug === venue.slug && o.date === date) && (
            <div className="rounded-xl px-3 py-2.5 mb-3 text-sm" data-testid="deal-banner" style={{ background: 'var(--brand-green-muted, var(--brand-primary-muted))', color: 'var(--text-primary)' }}>
              <Glyph name="tag" /> <b>Deals on {formatDate(date)}</b> — {offers.filter(o => o.venue_slug === venue.slug && o.date === date).map(o => `${o.discount_percent}% off ${fmtClockRange(o.start_time, o.end_time)}`).join(', ')}. Look for the tag on the times.
            </div>
          )}
          {closedOnDate && (
            <div className="rounded-xl px-4 py-5 text-center text-sm" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
              {venue!.name} is closed on {DAY_PLURALS[dayKeyOfDate(date!)]}. Pick another day.
            </div>
          )}
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 lg:gap-3">
            {timeSlots.map(t => {
              const available = isSlotAvailable(t)
              const peak = isPeakTime(date, t)
              const waiting = !available && !!waitFor(t)
              const waitable = !available && (waiting || canWaitFor(t))
              const beyondClose = !available && !waitable && !!openingDay && !!duration && toMinutes(t) + duration * 60 > toMinutes(openingDay.close)
              const deal = available ? offerAt(freeCourtsAt(t)[0], t) : null
              const dealList = deal ? computeCourtPrice(freeCourtsAt(t)[0] as any, date!, t, duration!, 0, priceTests) : 0
              if (waitable) {
                return (
                  <button key={t} onClick={() => { setWaitSheet(t); playSelectionSound() }}
                    aria-label={waiting ? `${fmtClock(t)}, you are waiting for this time` : `${fmtClock(t)} is full. Notify me if it opens up`}
                    className="rounded-xl p-3 text-center transition-all"
                    style={{
                      background: waiting ? 'var(--brand-primary-muted)' : 'transparent',
                      border: `1.5px dashed ${waiting ? 'var(--brand-primary)' : 'var(--border-strong, var(--border))'}`,
                      color: 'var(--text-primary)', cursor: 'pointer',
                    }}>
                    <div className="text-sm font-semibold" style={{ opacity: 0.7 }}>{fmtClock(t)}</div>
                    <div className="text-[10px] mt-0.5 font-bold" style={{ color: 'var(--brand-primary-text)' }}>
                      <Glyph name="bell" /> {waiting ? 'Waiting' : 'Notify me'}
                    </div>
                  </button>
                )
              }
              return (
                <button key={t} {...whyNot(!available && "That time isn't free. Pick another one", () => { setTime(t); setStep(courtChoice ? 'court' : 'confirm'); playSelectionSound() })}
                  className="rounded-xl px-1.5 py-3 text-center transition-all whitespace-nowrap"
                  data-picked={time === t ? 'yes' : undefined}
                  style={time === t && available ? { ...PICKED, cursor: 'pointer' } : {
                    background: !available ? 'var(--bg-raised)' : 'var(--bg-surface)',
                    border: available ? '1px solid var(--border)' : '1px solid transparent',
                    color: !available ? 'var(--text-subtle)' : 'var(--text-primary)',
                    cursor: !available ? 'not-allowed' : 'pointer',
                    opacity: !available ? 0.4 : 1,
                  }}
                  onMouseEnter={e => { if (available && time !== t) e.currentTarget.style.borderColor = 'var(--brand-primary)' }}
                  onMouseLeave={e => { if (available && time !== t) e.currentTarget.style.borderColor = 'var(--border)' }}
                >
                  <div className="text-[15px] font-extrabold">{fmtClock(t)}</div>
                  {deal ? (
                    <div className="text-[10px] mt-0.5 font-bold" data-testid="deal-tile" style={{ color: 'var(--brand-green, var(--brand-primary-text))' }}>
                      <Glyph name="tag" /> {deal.lastMinute ? 'Last-minute' : 'Deal'} {formatPrice(deal.price, currency)} <s style={{ opacity: 0.6 }}>{formatPrice(dealList, currency)}</s>
                    </div>
                  ) : available && (
                    <div className="text-[10px] mt-0.5 font-bold" data-testid="time-kind"
                      style={{ color: peak ? 'var(--brand-accent)' : 'var(--go-text)' }}>
                      {peak ? <><Glyph name="bolt" /> Peak</> : '✓ Off-peak'}
                    </div>
                  )}
                  {!available && <div className="text-[10px] mt-0.5">{beyondClose ? 'Closed' : 'Taken'}</div>}
                </button>
              )
            })}
          </div>
          {waitlistOn && myWaits.length >= 5 && (
            <p className="text-xs mt-3" style={{ color: 'var(--text-subtle)' }}>You can wait for up to 5 times at once.</p>
          )}

          {/* The "Notify me" sheet for one full start time. */}
          {waitSheet && venue && date && duration && (
            <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Wait for this time"
              style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => !waitBusy && setWaitSheet(null)}>
              <div className="w-full max-w-lg rounded-t-3xl p-5 pb-7" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} onClick={e => e.stopPropagation()}>
                <div className="mx-auto mb-4 h-1 w-10 rounded-full" style={{ background: 'var(--border)' }} />
                {waitFor(waitSheet) ? (
                  <>
                    <div className="text-lg font-bold mb-1" style={{ color: 'var(--text-primary)' }}>You&apos;re on the list</div>
                    <p className="text-sm mb-4" style={{ color: 'var(--text-muted)' }}>We&apos;ll tell you the moment a court at {fmtClock(waitSheet)} opens up. First to book it gets it.</p>
                  </>
                ) : (
                  <>
                    <div className="text-lg font-bold mb-1" style={{ color: 'var(--text-primary)' }}>Tell me if {fmtClock(waitSheet)} opens up</div>
                    <p className="text-sm mb-4" style={{ color: 'var(--text-muted)' }}>If someone cancels, we&apos;ll tell you straight away. First to book it gets it.</p>
                  </>
                )}
                <div className="rounded-xl mb-4" style={{ background: 'var(--bg-raised)' }}>
                  {[
                    ['Club', venue.name],
                    ['When', `${formatDate(date)}, ${fmtClockRange(waitSheet, addHoursDecimal(waitSheet, (waitFor(waitSheet)?.duration_minutes ?? duration * 60) / 60))}`],
                    ['Court', 'Any court'],
                    ['Tell me by', 'Notification + bell'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between px-3.5 py-2.5 text-sm" style={{ borderBottom: '1px solid var(--border)' }}>
                      <span style={{ color: 'var(--text-muted)' }}>{k}</span>
                      <span className="font-medium text-right ml-4" style={{ color: 'var(--text-primary)' }}>{v}</span>
                    </div>
                  ))}
                </div>
                {waitFor(waitSheet) ? (
                  <button disabled={waitBusy} onClick={() => stopWait(waitSheet)} className="w-full rounded-xl py-3 text-sm font-bold"
                    style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)', minHeight: 48 }}>
                    {waitBusy ? 'Stopping…' : 'Stop waiting'}
                  </button>
                ) : (
                  <button disabled={waitBusy} onClick={() => joinWait(waitSheet)} className="w-full rounded-xl py-3 text-sm font-bold"
                    style={{ background: '#d4f53c', color: '#17240a', minHeight: 48 }}>
                    {waitBusy ? 'Saving…' : <><Glyph name="bell" /> Notify me</>}
                  </button>
                )}
                <button disabled={waitBusy} onClick={() => setWaitSheet(null)} className="w-full mt-2 py-2.5 text-sm" style={{ color: 'var(--text-subtle)' }}>Close</button>
              </div>
            </div>
          )}
        </div>
      )}

      {step === 'court' && venue && date && time && duration && (
        <CourtPicker courts={selectableCourts} listed={VENUES.find(v => v.slug === venue.slug)?.courts ?? null}
          freeIds={new Set(freeAtTime.map(c => c.id))} timeLabel={fmtClock(time)} pickedId={pickedCourt?.id ?? null}
          priceLabel={id => { const c = selectableCourts.find(x => x.id === id); if (!c) return ''; return formatPrice(computeCourtPrice(c, date, time, duration, 0, priceTests), currency) }}
          onPick={id => { setPickedCourtId(id); playSelectionSound() }}
          onContinue={() => { setStep('confirm'); playSelectionSound() }} />
      )}

      </>, { title: stepMeta[step].title, subtitle: stepMeta[step].subtitle, back: groupNow === 'where' && whereBack })}

      {/* STEP: Confirm */}
      {step === 'confirm' && (
        <>
          {confirmStage === 'players' && askCard(<div className="flex flex-col gap-4">
          {homeSlug && venue && venue.slug !== homeSlug && memberDiscount(plans, { tier, homeSlug, bookingSlug: homeSlug }) > 0 && (
            <div className="rounded-xl px-3.5 py-3 text-xs leading-relaxed" data-testid="away-note" style={{ background: 'var(--brand-primary-muted)', color: 'var(--text-muted)' }}>
              <b style={{ color: 'var(--text-primary)' }}>Away from home.</b> Your {planOf(effectivePlans(plans, homeSlug), tier).name} plan discount applies at {homeVenue?.name ?? 'your home club'} only, so this is {venue.name}&apos;s normal price{confirmOffer ? `. The ${confirmOffer.offer.discount_percent}% is their deal, open to everyone.` : '.'}
            </div>
          )}


          {/* Open play toggle. This is where most members meet the feature,
              so it carries the same name as the nav item they'll later go
              looking for it under. It was "Open to other players?" here,
              "Find a game" in the nav, "open matches" on that page and
              "Open Play" in Admin — all the same thing. */}
          <div className="rounded-2xl p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}><Glyph name="racket" /> Open play</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--text-subtle)' }}>List your spare seats so other members can join</div>
              </div>
              <button onClick={() => setMakePublic(!makePublic)}
                style={{
                  width: 44, height: 24, borderRadius: 12, flexShrink: 0,
                  background: makePublic ? 'var(--brand-primary)' : 'var(--bg-raised)',
                  border: '1px solid var(--border)', position: 'relative', transition: 'background 0.15s',
                }}>
                <div style={{
                  position: 'absolute', top: 2, left: makePublic ? 22 : 2,
                  width: 18, height: 18, borderRadius: '50%',
                  background: makePublic ? 'var(--brand-primary-on)' : 'var(--text-subtle)',
                  transition: 'left 0.15s',
                }} />
              </button>
            </div>
            {makePublic && (
              <div className="mt-3 space-y-3">
                <div className="flex gap-2">
                  {(['casual', 'competitive'] as const).map(t => (
                    <button key={t} onClick={() => setMatchType(t)}
                      className="flex-1 py-2 rounded-lg text-xs font-medium capitalize"
                      style={{
                        background: matchType === t ? 'var(--brand-primary)' : 'var(--bg-raised)',
                        color: matchType === t ? 'var(--brand-primary-on)' : 'var(--text-muted)',
                        border: '1px solid var(--border)',
                      }}>
                      {t}
                    </button>
                  ))}
                </div>
                <LevelRangePicker rating={myRating} min={levelRange.min} max={levelRange.max} openToAll={openToAll} venueSlug={venue?.slug ?? null}
                  onRange={(min, max) => setLevelRange({ min, max })} onOpenToAll={setOpenToAll} />
                <input type="text" className="input text-sm" placeholder="Add a note (optional)"
                  value={matchNotes} onChange={e => setMatchNotes(e.target.value)} maxLength={100} />
              </div>
            )}
          </div>


          <div className="rounded-2xl p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            {/* Who's playing: just you, friends you pick (each pays their share), or first come, first serve (one link
                for your group; the first to pay take the spots). */}
            <div className="text-sm font-extrabold mb-2" style={{ color: 'var(--text-primary)' }}>Who&apos;s playing?</div>
            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Who's playing?">
              {([
                { key: 'me', title: 'Just me / I\u2019ll pay it all', sub: 'You pay the whole court' },
                { key: 'friends', title: 'Split with friends I pick', sub: 'Choose who\u2019s in, each pays their share' },
                ...(invitesAvailable ? [{ key: 'fcfs', title: 'First come, first serve', sub: `Share one link with your group. The first ${inviteSeats || 3} to pay get the spots.` }] : []),
              ] as const).map(o => {
                const on = (o.key === 'me' && !splitEnabled) || (o.key === 'friends' && splitEnabled && !firstCome) || (o.key === 'fcfs' && splitEnabled && firstCome)
                return (
                  <button key={o.key} type="button" role="radio" aria-checked={on} data-testid={`who-${o.key}`}
                    onClick={() => {
                      if (o.key === 'me') { setSplitEnabled(false); setFirstCome(false); setInviteSeats(0); setSplitPlayers([]) }
                      else if (o.key === 'friends') { setSplitEnabled(true); if (firstCome) setInviteSeats(0); setFirstCome(false) }
                      else { setSplitEnabled(true); setFirstCome(true); setSplitPlayers([]); setInviteSeats(n => (n > 0 ? n : 3)) }
                    }}
                    className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left"
                    style={{ background: on ? 'var(--brand-primary-muted)' : 'var(--bg-raised)', border: `1.5px solid ${on ? 'var(--brand-primary)' : 'var(--border)'}` }}>
                    {o.key === 'fcfs' && <span className="shrink-0" style={{ color: 'var(--text-primary)' }}><BallIcon size={18} /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{o.title}</span>
                      <span className="block text-[11.5px] mt-0.5" style={{ color: 'var(--text-subtle)' }}>{o.sub}</span>
                    </span>
                    <span aria-hidden className="shrink-0 rounded-full" style={{ width: 18, height: 18, border: '2px solid var(--brand-primary)', background: on ? 'radial-gradient(var(--brand-primary) 45%, transparent 50%)' : 'transparent' }} />
                  </button>
                )
              })}
            </div>
            {splitEnabled && firstCome && (
              <div className="mt-3 rounded-xl px-3 py-3" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }} data-testid="fcfs-box">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Spots to fill</span>
                  <span className="flex items-center gap-2">
                    <button type="button" aria-label="One spot fewer" disabled={inviteSeats <= 1} onClick={() => setInviteSeats(n => Math.max(1, n - 1))} className="rounded-full disabled:opacity-40" style={{ width: 32, height: 32, border: '1px solid var(--border)', color: 'var(--text-primary)', fontWeight: 900 }}>–</button>
                    <span className="text-base font-black w-4 text-center" style={{ color: 'var(--text-primary)' }} data-testid="fcfs-spots">{inviteSeats}</span>
                    <button type="button" aria-label="One spot more" disabled={inviteSeats >= 3} onClick={() => setInviteSeats(n => Math.min(3, n + 1))} className="rounded-full disabled:opacity-40" style={{ width: 32, height: 32, background: 'var(--brand-primary)', color: '#ffffff', fontWeight: 900 }}>+</button>
                  </span>
                </div>
                <div className="text-[12px] mt-2" style={{ color: 'var(--text-muted)' }}>
                  You pay {formatPrice(bookerShareCents(courtPrice, inviteSeats + 1) / 100, currency)} now. Everyone else pays {formatPrice(friendShareCents(courtPrice, inviteSeats + 1) / 100, currency)} to take a spot. You&apos;ll get the link to share once you&apos;ve paid.
                </div>
                <div className="text-[11.5px] mt-1.5" style={{ color: 'var(--text-subtle)' }}>If spots are still empty near the game, we&apos;ll ask you to cover them or the court is released.</div>
              </div>
            )}
            {splitEnabled && !firstCome && (
              <div className="mt-3 space-y-2">
                {invitesAvailable && (
                  <div className="rounded-xl px-3 py-2.5" style={{ background: 'var(--bg-raised)', border: '1px dashed var(--border)' }}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block text-sm" style={{ color: 'var(--text-primary)' }}>Mate not on PadelTech yet?</span>
                        <span className="block text-[11px] mt-0.5" style={{ color: 'var(--text-subtle)' }}>
                          Send them a link on WhatsApp or email. They join when they sign up.
                        </span>
                      </span>
                      <button type="button" {...whyNot(seatsFull && 'Every spot in this game is already taken', () => setInviteSeats(n => n + 1))}
                        className="shrink-0 rounded-lg px-3 py-2 text-xs font-bold whitespace-nowrap"
                        style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)', border: '1px solid var(--brand-primary)' }}>
                        + Invite
                      </button>
                    </div>
                    {Array.from({ length: inviteSeats }, (_, i) => (
                      <div key={i} className="flex items-center justify-between gap-3 mt-2 px-3 py-2 rounded-xl"
                        style={{ background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)' }}>
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center rounded-full text-[11px] font-bold shrink-0"
                            style={{ width: 22, height: 22, border: '1.5px dashed var(--brand-primary-text)', color: 'var(--brand-primary-text)' }}>+</span>
                          <span className="text-sm truncate" style={{ color: 'var(--brand-primary-text)' }}>Invite link {i + 1}</span>
                        </span>
                        <span className="flex items-center gap-3 shrink-0">
                          <span className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--brand-primary-text)' }}>
                            {formatPrice(friendShareCents(courtPrice, seatCount + 1) / 100, currency)} each
                          </span>
                          <button type="button" onClick={() => setInviteSeats(n => Math.max(0, n - 1))}
                            className="text-xs" style={{ color: 'var(--text-subtle)' }}>Remove</button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="text-xs mb-1" style={{ color: 'var(--text-subtle)' }}>Select up to 3 players to split with</div>
                {(() => {
                  const searching = playerQuery.trim().length >= 2
                  const listed = searching ? playerResults : recentPlayers
                  // Whoever is already selected stays on screen even when the
                  // current list doesn't contain them -- otherwise clearing the
                  // search box would hide a pick without unmaking it.
                  const pinned = splitPlayers
                    .filter(id => !listed.some(p => p.id === id))
                    .flatMap(id => knownPlayers[id] ? [knownPlayers[id]] : [])
                  const rows = [...pinned, ...listed].filter(p => p.id !== userId)
                  return (
                    <>
                      {rows.map(p => {
                        const selected = splitPlayers.includes(p.id)
                        return (
                          <button key={p.id} onClick={() => setSplitPlayers(prev => selected ? prev.filter(id => id !== p.id) : prev.length + inviteSeats < 3 ? [...prev, p.id] : prev)}
                            className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl transition-all"
                            style={{
                              background: selected ? 'var(--brand-primary-muted)' : 'var(--bg-raised)',
                              border: selected ? '1px solid var(--brand-primary)' : '1px solid var(--border)',
                              boxShadow: selected ? 'var(--glow-primary)' : 'none',
                            }}>
                            <span aria-hidden className="inline-flex items-center justify-center rounded-full shrink-0 text-[11px] font-black" style={{ width: 32, height: 32, background: pickerColour(p.id), color: '#0b1220' }}>{pickerInitials(p)}</span>
                            <span className="min-w-0 flex-1 text-left" data-testid="picker-player">
                              <span className="block text-sm font-bold truncate" style={{ color: selected ? 'var(--brand-primary-text)' : 'var(--text-primary)' }}>{pickerName(p)}</span>
                              <span className="block text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-subtle)' }}>
                                {[SKILL_LEVELS.find(l => l.value === p.skill_level)?.label ?? null, p.home_venue_slug ? (VENUES.find(v => v.slug === p.home_venue_slug)?.name ?? null)?.replace(/^Pacific Padel\s+/i, '') ?? null : null,
                                  p.splitCount !== undefined ? `split ${p.splitCount} ${p.splitCount === 1 ? 'court' : 'courts'} together` : null].filter(Boolean).join(' · ') || 'Player'}
                              </span>
                            </span>
                            {selected && <span className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--brand-primary-text)' }}>{formatPrice(friendShareCents(courtPrice, seatCount + 1) / 100, currency)} each</span>}
                          </button>
                        )
                      })}
                      {rows.length === 0 && (
                        <div className="text-xs text-center py-3" style={{ color: 'var(--text-subtle)' }}>
                          {searching
                            ? (searchingPlayers ? 'Searching…' : `No players found for "${playerQuery.trim()}"`)
                            : 'Search for the players you want to split with. Once you have shared a court with someone, they show up here automatically.'}
                        </div>
                      )}
                      <div className="flex items-center gap-2 px-3 py-2 rounded-xl" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" style={{ color: 'var(--text-subtle)', flexShrink: 0 }}><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
                        <input
                          type="text"
                          value={playerQuery}
                          onChange={e => setPlayerQuery(e.target.value)}
                          placeholder={recentPlayers.length ? 'Search for someone else' : 'Search by name'}
                          className="w-full bg-transparent text-sm outline-none"
                          style={{ color: 'var(--text-primary)' }}
                        />
                        {playerQuery && (
                          <button onClick={() => setPlayerQuery('')} className="text-xs" style={{ color: 'var(--text-subtle)', flexShrink: 0 }}>Clear</button>
                        )}
                      </div>
                    </>
                  )
                })()}
                {seatCount > 0 && (
                  <div className="text-xs pt-2 text-center" style={{ color: 'var(--text-muted)' }}>
                    You pay {formatPrice(bookerShareCents(courtPrice, seatCount + 1) / 100, currency)}
                    {splitPlayers.length > 0 && ' - others notified to pay their share'}
                    {inviteSeats > 0 && (splitPlayers.length > 0 ? '. ' : ' - ') + 'Invite links are ready on My Bookings once you\'ve paid'}
                  </div>
                )}
              </div>
            )}
          </div>

          <button type="button" onClick={() => { setConfirmStage(askRegular ? 'regular' : 'pay'); playSelectionSound() }} data-testid="confirm-continue"
            className="btn-main">Continue</button>
          </div>, { title: 'Anyone playing with you?', subtitle: 'Leave it as it is if it is just you.' })}

          {confirmStage === 'regular' && askRegular && askCard(<div className="flex flex-col gap-4">
          {regularAllowed && assignedCourt && date && time && (
            <div className="rounded-2xl p-4" data-testid="regular-card" style={{ background: 'var(--bg-surface)', border: `1px solid ${regular ? 'var(--brand-primary)' : 'var(--border)'}`, boxShadow: 'var(--shadow-float)' }}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}><span className="inline-flex items-center gap-1.5"><RepeatIcon size={14} />Make it a regular</span></div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-subtle)' }}>Same time every {weekdayPlural(date).slice(0, -1)}</div>
                </div>
                <button role="switch" aria-checked={regular} aria-label="Make it a regular" onClick={() => setRegular(r => !r)}
                  style={{ width: 44, height: 24, borderRadius: 12, flexShrink: 0, background: regular ? 'var(--brand-primary)' : 'var(--bg-raised)', border: '1px solid var(--border)', position: 'relative', transition: 'background 0.15s' }}>
                  <div style={{ position: 'absolute', top: 2, left: regular ? 22 : 2, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left 0.15s' }} />
                </button>
              </div>
              {regular && (
                <>
                  <div className="flex gap-2 mt-3">
                    {WEEK_OPTIONS.map(w => (
                      <button key={w} onClick={() => setRegularWeeks(w)} aria-pressed={regularWeeks === w}
                        className="flex-1 rounded-xl py-2.5 text-sm font-bold"
                        style={{ background: regularWeeks === w ? 'var(--brand-primary-muted)' : 'var(--bg-raised)', border: `1px solid ${regularWeeks === w ? 'var(--brand-primary)' : 'var(--border)'}`, color: regularWeeks === w ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                        {w} weeks
                      </button>
                    ))}
                  </div>
                  {!regularPlan ? (
                    <div className="text-xs mt-3" style={{ color: 'var(--text-subtle)' }}>Checking the later weeks…</div>
                  ) : (
                    <>
                      <div className="grid grid-cols-4 gap-2 mt-3">
                        <div className="rounded-xl py-2 text-center text-xs font-bold" style={{ background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)' }}>
                          {dateLabel(date).num} {dateLabel(date).month}<div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>This week</div>
                        </div>
                        {regularPlan.map(p => {
                          const skipped = regularSkips.includes(p.date)
                          const lab = dateLabel(p.date)
                          if (!p.court) {
                            return (
                              <div key={p.date} className="rounded-xl py-2 text-center text-xs font-bold" style={{ background: 'var(--bg-raised)', border: '1px dashed var(--brand-yellow)', color: 'var(--text-muted)' }}>
                                {lab.num} {lab.month}<div className="text-[10px] font-semibold" style={{ color: 'var(--busy-amber)' }}>{p.reason === 'closed' ? 'Closed' : p.reason === 'peak_cap' ? 'Peak full' : 'Taken'}</div>
                              </div>
                            )
                          }
                          return (
                            <button key={p.date} onClick={() => setRegularSkips(prev => skipped ? prev.filter(d => d !== p.date) : [...prev, p.date])}
                              aria-pressed={!skipped} aria-label={`${lab.num} ${lab.month}, ${skipped ? 'skipped' : 'booked'}`}
                              className="rounded-xl py-2 text-center text-xs font-bold"
                              style={{ background: 'var(--bg-raised)', border: `1px ${skipped ? 'dashed' : 'solid'} var(--border)`, opacity: skipped ? 0.55 : 1, color: 'var(--text-primary)' }}>
                              {lab.num} {lab.month}
                              <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>{skipped ? 'Skipped' : formatPrice(computeCourtPrice(p.court as any, p.date, time, duration!, discount, priceTests), currency)}</div>
                            </button>
                          )
                        })}
                      </div>
                      <div className="text-xs mt-3 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {regularBlocked.length > 0 && <>{regularBlocked.length === 1 ? '1 week is' : `${regularBlocked.length} weeks are`} already taken, so we&apos;ll skip {regularBlocked.length === 1 ? 'it' : 'them'}. </>}
                        {prepayActive
                          ? <>Tap a week to skip it. Every week is paid now, and a week you skip later is refunded to your card.</>
                          : <>Tap a week to skip it. You pay for this week now. {regularBookable.length} more {regularBookable.length === 1 ? 'week is' : 'weeks are'} held, each paid about a week before.</>}
                      </div>
                      {prepayOn && regularBookable.length > 0 && (
                        <div role="radiogroup" aria-label="How do you want to pay?" data-testid="pay-mode" className="mt-4">
                          <div className="text-[11px] font-extrabold uppercase mb-2" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>How do you want to pay?</div>
                          <div className="flex flex-col gap-2.5">
                            {([[false, 'Week by week', 'Pay this week now. Each later week is held and paid about 48 hours before.', firstCents], [true, `All ${regularBookable.length + 1} weeks now`, 'One payment. Every week is paid and locked in.', firstCents + laterCents]] as const).map(([val, title, sub, cents]) => (
                              <button key={String(val)} type="button" role="radio" aria-checked={prepay === val} onClick={() => setPrepay(val)} data-testid={val ? 'pay-all-weeks' : 'pay-weekly'}
                                className="flex items-start gap-3 rounded-2xl px-3.5 py-3 text-left"
                                style={{ background: prepay === val ? 'var(--brand-primary-muted)' : 'var(--bg-raised)', border: `1px solid ${prepay === val ? 'var(--brand-primary)' : 'var(--border)'}` }}>
                                <span className="mt-0.5 shrink-0 rounded-full" style={{ width: 18, height: 18, border: `2px solid ${prepay === val ? 'var(--brand-primary)' : 'var(--text-subtle)'}`, background: prepay === val ? 'radial-gradient(var(--brand-primary) 45%, transparent 50%)' : 'transparent' }} />
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{title}</span>
                                  <span className="block text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{sub}</span>
                                </span>
                                <span className="text-sm font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{formatPrice(cents / 100, currency)}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {splitEnabled && regular && regularAllowed && regularBookable.length > 0 && splitPlayers.length > 0 && (
                  <div role="radiogroup" aria-label="Which weeks to split" data-testid="split-weeks" className="pt-3 flex flex-col gap-2.5">
                    {([[true, 'Everyone, every week', `${splitNames.length > 0 && splitNames.length === splitPlayers.length ? `${joinNames(splitNames)} ${splitNames.length === 1 ? 'is' : 'are'}` : 'They are'} asked to pay their share of each week. You pay ${formatPrice(bookerShareCents(computeCourtPrice(assignedCourt as any, date!, time!, duration!, discount, priceTests), splitPlayers.length + 1) / 100, currency)} a week.`], [false, 'Just this week', 'The later weeks stay with you.']] as const).map(([val, title, sub]) => (
                      <button key={String(val)} type="button" role="radio" aria-checked={splitAllWeeks === val} onClick={() => setSplitAllWeeks(val)} data-testid={val ? 'split-all-weeks' : 'split-this-week'}
                        className="flex items-start gap-3 rounded-2xl px-3.5 py-3 text-left"
                        style={{ background: splitAllWeeks === val ? 'var(--brand-primary-muted)' : 'var(--bg-raised)', border: `1px solid ${splitAllWeeks === val ? 'var(--brand-primary)' : 'var(--border)'}` }}>
                        <span className="mt-0.5 shrink-0 rounded-full" style={{ width: 18, height: 18, border: `2px solid ${splitAllWeeks === val ? 'var(--brand-primary)' : 'var(--text-subtle)'}`, background: splitAllWeeks === val ? 'radial-gradient(var(--brand-primary) 45%, transparent 50%)' : 'transparent' }} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{title}</span>
                          <span className="block text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{sub}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
          <button type="button" onClick={() => { setConfirmStage('pay'); playSelectionSound() }} data-testid="confirm-continue"
            className="btn-main">Continue</button>
          </div>, { title: 'Same time every week?', subtitle: 'A regular holds the court for you. You can skip any week.' })}

          {confirmStage === 'pay' && askCard(<div className="flex flex-col gap-4">
          <div className="rounded-2xl p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
            {[
              ['Venue', venue?.name],
              ['Court', assignedCourt ? `${assignedCourt.name} — ${assignedCourt.type}` : '—'],
              ['Date', date ? formatDate(date) : ''],
              ['Time', time && duration ? fmtClockRange(time, addHoursDecimal(time, duration)) : ''],
              ['Duration', duration ? durationLabel(duration) : ''],
              ['Pricing', isPeak ? 'Peak rate' : 'Off-peak rate'],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between py-2 text-sm"
                style={{ borderBottom: '1px solid var(--border)' }}>
                <span className="font-semibold" style={{ color: 'var(--label-blue)' }}>{label}</span>
                <span className="font-semibold text-right ml-4" style={{ color: 'var(--text-primary)' }}>{value}</span>
              </div>
            ))}
            {saving > 0 && <>
              <div className="flex justify-between py-2 text-sm" style={{ borderBottom: '1px solid var(--border)' }} data-testid="pay-list-price">
                <span className="font-semibold" style={{ color: 'var(--label-blue)' }}>Court price</span>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{formatPrice(listPrice, currency)}</span>
              </div>
              <div className="flex justify-between py-2 text-sm" style={{ borderBottom: '1px solid var(--border)' }} data-testid="pay-discount">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{discountLabel}</span>
                <span className="font-extrabold" style={{ color: 'var(--go-text)' }}>−{formatPrice(saving, currency)}</span>
              </div>
            </>}
            <div className="flex justify-between pt-3">
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{seatCount > 0 ? 'Court total' : 'Total'}</span>
              <span className="text-xl price-figure" style={{ color: seatCount > 0 ? 'var(--text-muted)' : 'var(--brand-primary-text)'}}>{formatPrice(courtPrice, currency)}</span>
            </div>
            {seatCount > 0 && (
              <div className="flex justify-between items-baseline pt-3" data-testid="your-share">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Your share <span className="text-xs font-normal" style={{ color: 'var(--text-subtle)' }}>split {seatCount + 1} ways</span></span>
                <span className="text-xl price-figure" style={{ color: 'var(--brand-primary-text)'}}>{formatPrice(bookerShareCents(courtPrice, seatCount + 1) / 100, currency)}</span>
              </div>
            )}
            {prepayActive && (
              <div className="flex justify-between items-baseline pt-3" data-testid="prepay-row">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Plus {weeksPhrase(regularBookable.length)} now</span>
                <span className="text-xl" style={{ color: 'var(--brand-primary-text)', fontFamily: 'var(--font-display), Manrope, sans-serif', fontWeight: 700 }}>{formatPrice(laterCents / 100, currency)}</span>
              </div>
            )}
          </div>


          {giftOffered && (
            <div className="rounded-[16px] p-4" data-testid="gift-at-checkout" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              <button type="button" role="switch" aria-checked={useGift} onClick={() => setUseGift(u => !u)} data-testid="gift-toggle"
                className="w-full flex items-center justify-between gap-3 text-left">
                <span>
                  <span className="block text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>Use gift credit</span>
                  <span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{formatPrice(giftLeft / 100, currency)} left</span>
                </span>
                <span aria-hidden className="relative shrink-0 rounded-full transition-colors" style={{ width: 46, height: 28, background: useGift ? 'var(--brand-green)' : 'var(--bg-raised)', border: '1px solid var(--border)' }}>
                  <span className="absolute rounded-full bg-white transition-all" style={{ width: 22, height: 22, top: 2, left: useGift ? 20 : 2, boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
                </span>
              </button>
              {giftCents > 0 && (
                <div className="mt-3 pt-3 text-sm" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="flex justify-between py-0.5"><span style={{ color: 'var(--text-muted)' }}>Gift credit</span><span className="font-semibold" style={{ color: 'var(--brand-green)' }} data-testid="gift-line">−{formatPrice(giftCents / 100, currency)}</span></div>
                  <div className="flex justify-between py-0.5"><span className="font-semibold" style={{ color: 'var(--text-primary)' }}>To pay</span><span className="font-bold" style={{ color: 'var(--text-primary)' }} data-testid="to-pay-line">{formatPrice(toPayCents / 100, currency)}</span></div>
                </div>
              )}
            </div>
          )}
          {giftCovers
            ? <button type="button" onClick={handleConfirm} disabled={submitting} className="btn-main btn-main-lime" style={{ borderRadius: 16, minHeight: 60, fontSize: 17 }} data-testid="booking-gift-pay">{submitting ? 'Booking…' : 'Book it, paid with gift credit'}</button>
            : <PayButton amount={formatPrice(toPayCents / 100, currency)} onClick={handleConfirm} busy={submitting} busyText="Confirming…" testId="booking-pay-now" ariaLabel={`Pay ${formatPrice(toPayCents / 100, currency)}`} />}
          {regular && regularBookable.length > 0 && date && (() => {
            const day = weekdayPlural(date).slice(0, -1), days = weekdayPlural(date), n = regularBookable.length
            return (
              <p className="text-xs text-center leading-relaxed" data-testid="pay-note" style={{ color: 'var(--text-muted)' }}>
                {prepayActive
                  ? `This ${day} and the next ${n} ${n === 1 ? day : days} are all paid now. Every week is locked in.`
                  : `This ${day} now. The next ${n} ${n === 1 ? day : days} ${n === 1 ? 'is' : 'are'} held and paid about 48 hours before.`}
              </p>
            )
          })()}
          </div>, { title: 'Check and pay' })}
        </>
      )}
      </div>

      </SidePanelLayout>
    </div>
  )
}















































