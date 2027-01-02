'use client'
// The free times for changing a booking, asked for as soon as the booking is opened, so Change booking comes up complete
// instead of opening small and growing when they arrive. Used once, and only while they're fresh (the club checks again
// when the change is made).
const FRESH = 60_000
const held = new Map<string, { at: number; ask: Promise<any | null> }>()
const key = (id: string, dates: string[]) => `${id}|${dates.join(',')}`
// The answer, or null when there was no answer at all (no connection). `ok` says whether it worked.
const ask = (id: string, dates: string[]) => fetch(`/api/reschedule-booking?bookingId=${id}&dates=${dates.join(',')}`).then(async r => ({ ok: r.ok, ...(await r.json().catch(() => ({}))) })).catch(() => null)
const plusDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)

/** The days on the buttons: the booking's own day (or today) and the two after it, as far ahead as the club takes bookings. */
export function nearDays(today: string, startDate: string, windowDays: number): string[] {
  const first = startDate > today ? startDate : today, last = plusDays(today, windowDays)
  return [first, plusDays(first, 1), plusDays(first, 2)].filter(d => d <= last)
}
export function getTimesReady(id: string, dates: string[]) {
  if (dates.length === 0) return
  const k = key(id, dates), was = held.get(k)
  if (!was || Date.now() - was.at > FRESH) held.set(k, { at: Date.now(), ask: ask(id, dates) })
}
export async function takeTimes(id: string, dates: string[]): Promise<any | null> {
  const k = key(id, dates), was = held.get(k)
  held.delete(k)
  const got = was && Date.now() - was.at <= FRESH ? await was.ask : null
  return got?.ok ? got : ask(id, dates)
}
