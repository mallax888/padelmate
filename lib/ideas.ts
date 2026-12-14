// The five starter ideas on the Ideas page: ready-made ways for a new club to fill its courts, offered from day one
// (the booking-based suggestions in lib/insights.ts only appear once a club has about 40 games). An owner taps
// "Try it", it runs four weeks, then they keep it or it stops by itself. A manager can only suggest one to the owner.
// Pure rules here; the database side is lib/ideas-server.ts (supabase/migrations/064_club_ideas.sql).

export type IdeaKind = 'welcome' | 'happy_hour' | 'last_minute' | 'bring_friend' | 'weekly'
export const IDEA_KINDS: IdeaKind[] = ['welcome', 'happy_hour', 'last_minute', 'bring_friend', 'weekly']
export const IDEA_WEEKS = 4

export type IdeaSettings = { percent?: number; start?: string; end?: string; credit?: number; hours?: number }
export type ClubIdea = {
  id: string; venue_slug: string; kind: IdeaKind; settings: IdeaSettings; status: 'trying' | 'kept' | 'stopped'
  starts_on: string; ends_on: string | null; price_test_id?: string | null; created_at?: string
}

// The choices an owner gets before switching an idea on.
export const PERCENTS = [10, 20, 30] as const
export const CREDITS = [5, 10, 20] as const
export const HAPPY_STARTS = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00'] as const
export const LAST_MINUTE_HOURS = 2

export const DEFAULTS: Record<IdeaKind, IdeaSettings> = {
  welcome: {},
  happy_hour: { percent: 20, start: '13:00', end: '15:00' },
  last_minute: { percent: 30, hours: LAST_MINUTE_HOURS },
  bring_friend: { credit: 10 },
  weekly: {},
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const plusHours = (t: string, h: number) => `${String(Number(t.slice(0, 2)) + h).padStart(2, '0')}:${t.slice(3, 5)}`

// What an owner sent, checked and filled in from the defaults; null when it isn't allowed.
export function cleanSettings(kind: IdeaKind, raw: unknown): IdeaSettings | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULTS[kind]
  if (kind === 'happy_hour') {
    const percent = r.percent ?? d.percent, start = r.start ?? d.start
    if (!(PERCENTS as readonly unknown[]).includes(percent) || typeof start !== 'string' || !(HAPPY_STARTS as readonly string[]).includes(start)) return null
    return { percent: percent as number, start, end: plusHours(start, 2) }
  }
  if (kind === 'last_minute') {
    const percent = r.percent ?? d.percent
    if (!(PERCENTS as readonly unknown[]).includes(percent)) return null
    return { percent: percent as number, hours: LAST_MINUTE_HOURS }
  }
  if (kind === 'bring_friend') {
    const credit = r.credit ?? d.credit
    if (!(CREDITS as readonly unknown[]).includes(credit)) return null
    return { credit: credit as number }
  }
  return {}
}

export const isIdeaKind = (k: unknown): k is IdeaKind => typeof k === 'string' && (IDEA_KINDS as string[]).includes(k)

// Running on this club date: kept for good, or trying and inside its four weeks.
export const ideaRunning = (i: Pick<ClubIdea, 'status' | 'starts_on' | 'ends_on'>, today: string) =>
  i.status === 'kept' ? i.starts_on <= today : i.status === 'trying' && i.starts_on <= today && (!i.ends_on || today <= i.ends_on)

export const runningIdea = (ideas: ClubIdea[] | null | undefined, venueSlug: string, kind: IdeaKind, today: string) =>
  (ideas ?? []).find(i => i.venue_slug === venueSlug && i.kind === kind && ideaRunning(i, today)) ?? null

const dayMs = 86400000
const dateMs = (d: string) => Date.parse(d + 'T00:00:00Z')
export const addDays = (d: string, n: number) => new Date(dateMs(d) + n * dayMs).toISOString().slice(0, 10)

// "Week 2 of 4", and how many days are left before it stops by itself.
export function ideaWeek(i: Pick<ClubIdea, 'starts_on' | 'ends_on' | 'status'>, today: string): { week: number; daysLeft: number } {
  const week = Math.min(IDEA_WEEKS, Math.max(1, Math.floor((dateMs(today) - dateMs(i.starts_on)) / dayMs / 7) + 1))
  const daysLeft = i.ends_on ? Math.max(0, Math.round((dateMs(i.ends_on) - dateMs(today)) / dayMs)) : 0
  return { week, daysLeft }
}

// Last-minute deals: a court booked within the last couple of hours before it starts gets the discount. Anything
// still bookable that close to the time is a court that would otherwise sit empty.
export function lastMinutePercent(ideas: ClubIdea[] | null | undefined, venueSlug: string, today: string, startMs: number, nowMs: number): number | null {
  const idea = runningIdea(ideas, venueSlug, 'last_minute', today)
  if (!idea) return null
  const lead = startMs - nowMs
  return lead > 0 && lead <= (idea.settings.hours ?? LAST_MINUTE_HOURS) * 3600000 ? (idea.settings.percent ?? 30) : null
}

// Happy hour is saved as a price test for weekdays in its two hours: the change per hour off the club's usual price.
export const happyHourChange = (pricePerHour: number, percent: number) => -Math.max(1, Math.round(pricePerHour * percent / 100))

// Weekly regulars: players who booked the same day and time at least twice in the last eight weeks and don't have
// a weekly game there yet. One suggestion per player and slot.
export type SlotBooking = { user_id: string | null; date: string; start_time: string; status: string; regular_id?: string | null }
export function weeklyCandidates(bookings: SlotBooking[], hasRegular: (userId: string, dow: number, time: string) => boolean): { userId: string; dow: number; time: string; times: number }[] {
  const seen = new Map<string, Set<string>>()
  for (const b of bookings) {
    if (!b.user_id || b.status !== 'confirmed' || b.regular_id) continue
    const dow = new Date(b.date + 'T12:00:00Z').getUTCDay(), time = b.start_time.slice(0, 5)
    const k = `${b.user_id}|${dow}|${time}`
    if (!seen.has(k)) seen.set(k, new Set())
    seen.get(k)!.add(b.date)
  }
  const out: { userId: string; dow: number; time: string; times: number }[] = []
  for (const [k, dates] of Array.from(seen.entries())) {
    if (dates.size < 2) continue
    const [userId, d, time] = k.split('|'); const dow = Number(d)
    if (!hasRegular(userId, dow, time)) out.push({ userId, dow, time, times: dates.size })
  }
  return out.sort((a, b) => b.times - a.times)
}

export const DAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
export function clock(t: string): string {
  const h = Number(t.slice(0, 2)), m = t.slice(3, 5)
  return `${h % 12 || 12}${m === '00' ? '' : ':' + m} ${h < 12 ? 'am' : 'pm'}`
}

// The words on each card. sign is $ or R.
export type IdeaCopy = { tag: string; title: string; why: string; detail: string }
export function ideaCopy(kind: IdeaKind, s: IdeaSettings, sign: string, price?: number | null): IdeaCopy {
  switch (kind) {
    case 'welcome': return { tag: 'WELCOME', title: 'Free drink with a first booking', why: 'New players come back when the first visit feels special.', detail: 'The desk sees "First visit" on Today' }
    case 'happy_hour': {
      const p = s.percent ?? 20, start = s.start ?? '13:00', end = s.end ?? plusHours(start, 2)
      const off = price ? ` · ${sign}${price} → ${sign}${price + happyHourChange(price, p)} an hour` : ''
      return { tag: 'HAPPY HOUR', title: `${p}% off weekdays, ${clock(start)} – ${clock(end)}`, why: 'Fills your quietest hours while the club is new.', detail: `Mon–Fri${off}` }
    }
    case 'last_minute': return { tag: 'LAST-MINUTE DEALS', title: `${s.percent ?? 30}% off courts booked in the last ${s.hours ?? LAST_MINUTE_HOURS} hours`, why: 'A court still empty that close to the time would earn nothing. This fills it.', detail: 'Your players get an alert when a court is free soon' }
    case 'bring_friend': return { tag: 'BRING A FRIEND', title: `${sign}${s.credit ?? 10} credit each for a new player`, why: 'Your keenest players bring the next ones in.', detail: 'Credit for both after the new player\'s first game' }
    case 'weekly': return { tag: 'WEEKLY REGULARS', title: 'Offer a weekly slot to repeat players', why: 'They booked the same time twice. Lock it in every week.', detail: 'Each player gets one friendly note' }
  }
}
