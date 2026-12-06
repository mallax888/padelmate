// Lessons on the server: a club's coaches, the free times for a lesson, and making the lesson booking. Reads and writes
// with the service client; callers check who is asking.
import { coachFrom, lengthsOf, freeLessonTimes, lessonPrice, spanOf, LESSON_DAYS_AHEAD, type Coach, type Span } from '@/lib/lessons'
import { loadVenueSettings, weekFor, isOpenForBooking } from '@/lib/venue-settings'
import { dayHours, fromMinutes, toMinutes } from '@/lib/venue-hours'
import { venueClock, addDaysStr } from '@/lib/today'
import { sortCourts } from '@/lib/court-pick'

// A database without the lessons change: no coaches, and nothing else breaks.
export const lessonsMissing = (e: any) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === '42703' || /coach/.test(String(e.message ?? '')))

export async function loadCoaches(admin: any, venueSlug: string, includeOff = false): Promise<Coach[] | null> {
  let q = admin.from('coaches').select('*').eq('venue_slug', venueSlug).order('created_at')
  if (!includeOff) q = q.eq('active', true)
  const { data, error } = await q
  if (error) return lessonsMissing(error) ? null : []
  const all = (data ?? []).map(coachFrom)
  // Players never see a coach without a price (one a manager added, waiting for the owner to price it).
  return includeOff ? all : all.filter(c => lengthsOf(c).length > 0)
}

export async function loadCoach(admin: any, id: unknown): Promise<Coach | null> {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return null
  const { data } = await admin.from('coaches').select('*').eq('id', id).maybeSingle()
  return data ? coachFrom(data) : null
}

const validDate = (d: unknown, today: string): d is string =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today && d <= addDaysStr(today, LESSON_DAYS_AHEAD)

// The free start times for a lesson with this coach on this day, each with a free court.
export async function lessonTimes(admin: any, coach: Coach, date: string, minutes: number, nowMs = Date.now()) {
  const clock = venueClock(coach.venue_slug, nowMs)
  if (!validDate(date, clock.date) || lessonPrice(coach, minutes) === null) return []
  const settings = await loadVenueSettings(admin)
  if (!isOpenForBooking(settings, coach.venue_slug)) return []
  const { data: courts } = await admin.from('courts').select('id, name').eq('venue_slug', coach.venue_slug).eq('is_active', true)
  const ordered = sortCourts((courts ?? []) as any[]).map((c: any) => c.id as string)
  if (!ordered.length) return []
  const { data: rows } = await admin.from('bookings').select('court_id, coach_id, start_time, end_time, status')
    .eq('date', date).in('status', ['pending', 'confirmed', 'blocked']).or(`court_id.in.(${ordered.join(',')}),coach_id.eq.${coach.id}`)
  const courtBusy: Record<string, Span[]> = {}
  const coachBusy: Span[] = []
  for (const r of (rows ?? []) as any[]) {
    const span = spanOf(r.start_time, r.end_time)
    if (ordered.includes(r.court_id)) (courtBusy[r.court_id] ??= []).push(span)
    if (r.coach_id === coach.id && r.status !== 'blocked') coachBusy.push(span)
  }
  return freeLessonTimes({
    coachHours: coach.hours, clubDay: dayHours(weekFor(settings, coach.venue_slug), date), date, minutes,
    courts: ordered, courtBusy, coachBusy, nowMinOnDate: date === clock.date ? clock.minutes : null,
  })
}

export type BookLessonResult = { ok: true; bookingId: string; courtId: string; price: number } | { ok: false; status: number; error: string }

// Makes the lesson booking (unpaid, like any booking before checkout): the time must still be free for the coach and a
// court. The first free court is tried, then the next if someone took it a moment ago.
export async function bookLesson(admin: any, userId: string, coach: Coach, date: unknown, time: unknown, minutes: unknown, nowMs = Date.now()): Promise<BookLessonResult> {
  const mins = Number(minutes)
  const price = lessonPrice(coach, mins)
  if (!coach.active || price === null) return { ok: false, status: 400, error: 'That lesson isn’t available.' }
  if (typeof time !== 'string' || !/^\d{2}:\d{2}$/.test(time) || typeof date !== 'string') return { ok: false, status: 400, error: 'Pick a time.' }
  const times = await lessonTimes(admin, coach, date, mins, nowMs)
  if (!times.some(t => t.time === time)) return { ok: false, status: 409, error: `${coach.name.split(' ')[0]} isn’t free then any more. Pick another time.` }
  const { data: courts } = await admin.from('courts').select('id, name').eq('venue_slug', coach.venue_slug).eq('is_active', true)
  const first = times.find(t => t.time === time)!.courtId
  const order = [first, ...sortCourts((courts ?? []) as any[]).map((c: any) => c.id).filter((id: string) => id !== first)]
  const end = fromMinutes(toMinutes(time) + mins)
  for (const courtId of order) {
    const { data, error } = await admin.from('bookings').insert({
      user_id: userId, court_id: courtId, date, start_time: `${time}:00`, end_time: `${end}:00`, duration_minutes: mins,
      status: 'confirmed', price_nzd: price, payment_method: 'card', coach_id: coach.id,
    }).select('id').single()
    if (!error) return { ok: true, bookingId: data.id, courtId, price }
    if (/coach_no_overlap/.test(error.message ?? '')) return { ok: false, status: 409, error: `${coach.name.split(' ')[0]} has just been booked then. Pick another time.` }
    if (error.code !== '23505' && error.code !== '23P01') return { ok: false, status: 500, error: 'Could not book the lesson. Please try again.' }
  }
  return { ok: false, status: 409, error: 'Every court has just gone at that time. Pick another.' }
}
