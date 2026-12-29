// The rules behind the player Home screen, as pure functions (no database, no clock of
// their own): which booking is next, what a player's "usual" slot is, how much a membership
// has saved them lately, who has paid their share. The page just feeds these what it loaded.
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'

export type HomeBooking = {
  id: string
  date: string
  start_time: string
  end_time?: string | null
  duration_minutes?: number | null
  status: string
  price_nzd: number
  discount_applied?: number | null
  regular_id?: string | null
  stripe_payment_id?: string | null
  pay_by?: string | null
  courts?: { id?: string; name?: string | null; type?: string | null; venue_slug?: string | null; is_indoor?: boolean | null } | null
}

const hhmm = (t: string): string => String(t).slice(0, 5)
const mins = (t: string): number => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
const venueOf = (b: HomeBooking): string | null => b.courts?.venue_slug ?? null
export const startsAtMs = (b: HomeBooking): number => startMs(b)
const startMs = (b: HomeBooking): number => {
  const slug = venueOf(b)
  return venueInstant(b.date, `${hhmm(b.start_time)}:00`, slug ? timezoneForVenueSlug(slug) : 'UTC').getTime()
}

export const greetingFor = (hour: number): string => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')

// The soonest confirmed booking that has not started.
export function nextGame<B extends HomeBooking>(bookings: B[], nowMs: number): B | null {
  const coming = bookings.filter(b => b.status === 'confirmed' && startMs(b) > nowMs).sort((a, b) => startMs(a) - startMs(b))
  return coming[0] ?? null
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const weekdayIndex = (date: string): number => new Date(date + 'T12:00:00Z').getUTCDay()

export type Usual = {
  weekday: number
  weekdayName: string
  startTime: string // HH:MM
  venueSlug: string
  courtName: string
  durationMin: number
  price: number
  times: number
}

export const USUAL_MIN_TIMES = 2
export const USUAL_WINDOW_DAYS = 120

// The slot someone books again and again: the same weekday, start time, club and length,
// played at least twice in the last four months. The most repeated wins; a tie goes to the
// one played most recently. Returns null when nothing repeats, so a new player is not shown
// a "usual" they do not have.
export function usualOf(bookings: HomeBooking[], nowMs: number): Usual | null {
  const since = nowMs - USUAL_WINDOW_DAYS * 86400000
  const groups = new Map<string, { b: HomeBooking; n: number; last: number }>()
  for (const b of bookings) {
    const slug = venueOf(b)
    if (!slug || (b.status !== 'confirmed' && b.status !== 'completed')) continue
    const at = startMs(b)
    if (at >= nowMs || at < since) continue
    const dur = Math.round(b.duration_minutes ?? 60)
    const key = `${weekdayIndex(b.date)}|${hhmm(b.start_time)}|${slug}|${dur}`
    const g = groups.get(key)
    if (!g) groups.set(key, { b, n: 1, last: at })
    else { g.n++; if (at >= g.last) { g.last = at; g.b = b } }
  }
  const best = Array.from(groups.values()).filter(g => g.n >= USUAL_MIN_TIMES).sort((x, y) => y.n - x.n || y.last - x.last)[0]
  if (!best) return null
  const b = best.b
  return {
    weekday: weekdayIndex(b.date), weekdayName: WEEKDAYS[weekdayIndex(b.date)], startTime: hhmm(b.start_time), venueSlug: venueOf(b)!,
    courtName: b.courts?.name ?? 'Court', durationMin: Math.round(b.duration_minutes ?? 60), price: Number(b.price_nzd) || 0, times: best.n,
  }
}

// The next date this usual slot could be booked: the first matching weekday that has not
// started yet.
export function nextOccurrence(u: Pick<Usual, 'weekday' | 'startTime' | 'venueSlug'>, nowMs: number): string {
  const tz = timezoneForVenueSlug(u.venueSlug)
  const today = new Date(nowMs)
  for (let i = 0; i < 9; i++) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i, 12))
    if (d.getUTCDay() !== u.weekday) continue
    const date = d.toISOString().slice(0, 10)
    if (venueInstant(date, `${u.startTime}:00`, tz).getTime() > nowMs) return date
  }
  return new Date(nowMs + 7 * 86400000).toISOString().slice(0, 10)
}

// The day "Book your usual" should open on: the first one, in the next month, that the player hasn't booked already.
// null when a weekly game already looks after that slot (there's nothing to book), or the month is full of them.
export function usualDay(u: Usual, bookings: HomeBooking[], nowMs: number, maxDays = 30): string | null {
  const from = mins(u.startTime), to = from + u.durationMin
  const clash = (date: string) => bookings.filter(b => b.date === date && b.status !== 'cancelled' && mins(hhmm(b.start_time)) < to && mins(hhmm(b.start_time)) + Math.round(b.duration_minutes ?? 60) > from)
  const first = nextOccurrence(u, nowMs)
  for (let i = 0; i <= maxDays; i += 7) {
    const date = new Date(Date.parse(first + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10)
    if (Date.parse(date + 'T00:00:00Z') > nowMs + maxDays * 86400000) return null
    const c = clash(date)
    if (!c.length) return date
    if (c.some(b => b.regular_id)) return null
  }
  return null
}

// What a membership discount took off the player's bookings over the last 30 days, in whole
// dollars: the list price (price / (1 - discount)) minus what they paid.
export function savedLast30(bookings: HomeBooking[], nowMs: number): number {
  const since = nowMs - 30 * 86400000
  let saved = 0
  for (const b of bookings) {
    if (b.status !== 'confirmed' && b.status !== 'completed') continue
    const d = Number(b.discount_applied) || 0
    if (d <= 0 || d >= 1) continue
    const at = startMs(b)
    if (at > nowMs || at < since) continue
    saved += Number(b.price_nzd) / (1 - d) - Number(b.price_nzd)
  }
  return Math.round(saved)
}

export type ShareRow = { status: string; name: string; free?: boolean; claimed?: boolean }
// Who has paid their share of a split booking and who has not yet.
// A free seat (the booker gave it away on a court they'd paid for) is a guest once someone takes it: on the court, but not
// "paid", as they paid nothing. One nobody has taken yet isn't shown.
export function shareSummary(rows: ShareRow[]): { paid: string[]; waiting: string[]; guests: string[] } {
  const live = rows.filter(r => r.status === 'paid' || r.status === 'pending')
  const free = (r: ShareRow) => r.status === 'paid' && r.free === true
  return {
    paid: live.filter(r => r.status === 'paid' && !free(r)).map(r => r.name),
    waiting: live.filter(r => r.status === 'pending').map(r => r.name),
    guests: live.filter(r => free(r) && r.claimed !== false).map(r => r.name),
  }
}

// "Sam", "Sam and Jo", "Sam, Jo and Alex".
export const nameList = (names: string[]): string => names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

// "Sam paid" / "Jo hasn't paid yet" chips for the next-game card.
export function shareChips(s: { paid: string[]; waiting: string[] }): { text: string; paid: boolean }[] {
  const chips: { text: string; paid: boolean }[] = []
  if (s.paid.length > 0) chips.push({ text: `${nameList(s.paid)} paid`, paid: true })
  if (s.waiting.length > 0) chips.push({ text: `${nameList(s.waiting)} ${s.waiting.length === 1 ? "hasn't" : "haven't"} paid yet`, paid: false })
  return chips
}

export const mapsUrl = (address: string): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`

// Where "Book again" opens on the Book page: that club, that day and that length, with the
// time left as the one tap.
// "Book your usual": that club, day, length, time and court, so the booking opens on Check and pay.
export const usualLink = (u: Usual, date: string): string =>
  `/book?wl=1&u=${encodeURIComponent(u.venueSlug)}&ud=${date}&um=${u.durationMin}&ut=${encodeURIComponent(u.startTime)}&uc=${encodeURIComponent(u.courtName)}`

// A day tapped in "This week": that club and day, the time left as the one tap.
export const dayLink = (venueSlug: string, date: string, durationMin = 60): string =>
  `/book?wl=1&u=${encodeURIComponent(venueSlug)}&ud=${date}&um=${durationMin}`

// "In 21 hrs", "In 40 min", "In 3 days": how long until a game starts, for the next-game ticket.
export function countdownLabel(b: HomeBooking, nowMs: number): string {
  const mins = Math.max(0, Math.round((startMs(b) - nowMs) / 60000))
  if (mins < 60) return `In ${Math.max(1, mins)} min`
  const hrs = Math.round(mins / 60)
  if (hrs < 36) return `In ${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`
  const days = Math.round(mins / 1440)
  return `In ${days} days`
}

// Whole days since 1970-01-01 for a YYYY-MM-DD date, and the Monday-to-Sunday week it falls in.
const dayNumber = (date: string): number => Math.floor(new Date(date + 'T00:00:00Z').getTime() / 86400000)
const weekNumber = (date: string): number => Math.floor((dayNumber(date) + 3) / 7)

// The "Your month" tiles on Home: games played so far this calendar month, and how many weeks
// in a row they have played (this week counts when they have already played in it; if they
// have not yet, the run is judged up to last week, so a quiet Monday does not reset it).
// `today` is the player's local date (YYYY-MM-DD) at their club.
export function monthSummary(bookings: HomeBooking[], nowMs: number, today: string): { games: number; weeks: number } {
  const played = bookings.filter(b => (b.status === 'confirmed' || b.status === 'completed') && startMs(b) <= nowMs)
  const games = played.filter(b => b.date.slice(0, 7) === today.slice(0, 7)).length
  const weeksPlayed = new Set(played.map(b => weekNumber(b.date)))
  let w = weekNumber(today)
  if (!weeksPlayed.has(w)) w -= 1
  let weeks = 0
  while (weeksPlayed.has(w)) { weeks++; w-- }
  return { games, weeks }
}

// How many different people the player has been on court with.
export const distinctPeople = (ids: (string | null | undefined)[], selfId: string): number =>
  new Set(ids.filter((x): x is string => !!x && x !== selfId)).size

// Which heading a booking sits under on My bookings: this week (Monday to Sunday), next week, or later.
export function weekGroup(date: string, today: string): 'This week' | 'Next week' | 'Later' {
  const d = weekNumber(date) - weekNumber(today)
  return d <= 0 ? 'This week' : d === 1 ? 'Next week' : 'Later'
}

// "Tonight", "Today", "Tomorrow" or "Sat 21 Nov" for a game on the Home screen. `today` is the player's local date.
export function dayWord(date: string, today: string, startTime: string): string {
  const d = dayNumber(date) - dayNumber(today)
  if (d === 0) return Number(String(startTime).slice(0, 2)) >= 17 ? 'Tonight' : 'Today'
  if (d === 1) return 'Tomorrow'
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', ...o }).format(new Date(date + 'T12:00:00Z'))
  return `${f({ weekday: 'short' })} ${f({ day: 'numeric' })} ${f({ month: 'short' })}`
}

// A level range as short as it can be written: 2.5 and 4.0 -> "2.5–4".
export const levelText = (min: number, max: number): string => {
  const t = (n: number) => n.toFixed(1).replace(/\.0$/, '')
  return `${t(min)}–${t(max)}`
}

// The bookings after the next game, soonest first, for the "Coming up" list on desktop Home.
export function comingUp<B extends HomeBooking>(bookings: B[], next: { id: string } | null, nowMs: number, limit = 3): B[] {
  return bookings
    .filter(b => b.status === 'confirmed' && b.id !== next?.id && startMs(b) > nowMs)
    .sort((a, b) => startMs(a) - startMs(b))
    .slice(0, limit)
}

// "today", "tomorrow" or "in 4 days", counted from the player's own today.
export function inDays(date: string, today: string): string {
  const d = dayNumber(date) - dayNumber(today)
  return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`
}

// The Monday-to-Sunday week that contains `today`, one entry a day, marking the days with a game booked.
export const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export function weekStrip(today: string, bookedDates: string[]): { date: string; weekday: string; day: number; booked: boolean; isToday: boolean }[] {
  const monday = dayNumber(today) - ((weekdayIndex(today) + 6) % 7)
  const booked = new Set(bookedDates)
  return WEEK_DAYS.map((weekday, i) => {
    const date = new Date((monday + i) * 86400000).toISOString().slice(0, 10)
    return { date, weekday, day: Number(date.slice(8, 10)), booked: booked.has(date), isToday: date === today }
  })
}
