import { withLink } from '@/lib/notify-links'
// Server-only: rain alerts for outdoor games. The 15-minute job sends them; the rain options page and /api/rain act
// on them. Everything here is quietly a no-op until the 073 database change has been run.
import { getVenue } from '@/lib/venues'
import { hoursUntilBooking } from '@/lib/timezone'
import { fmtHour } from '@/lib/clock'
import { venueClock } from '@/lib/today'
import { sendPushToUser } from '@/lib/push'
import { postUpdate } from '@/lib/chat-server'
import { fetchForecast, type WxDay } from '@/lib/weather-server'
import { RAIN_ALERT, alertDue, dryDay, gameRain } from '@/lib/rain'
import { allRows } from '@/lib/paged'

export type RainBooking = {
  id: string; user_id: string | null; court_id: string; date: string; start_time: string; end_time?: string | null
  duration_minutes: number | null; status: string; courts?: { name?: string | null; venue_slug?: string | null; is_indoor?: boolean | null } | null
}
export const RAIN_BOOKING_COLS = 'id, user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, stripe_payment_id, payment_method, courts(name, venue_slug, is_indoor)'

// One forecast per club per run.
export function forecastCache() {
  const seen = new Map<string, Promise<WxDay[] | null>>()
  return (slug: string): Promise<WxDay[] | null> => {
    if (!seen.has(slug)) {
      const v = getVenue(slug)
      seen.set(slug, v && v.lat != null && v.lng != null ? fetchForecast(v.lat, v.lng) : Promise.resolve(null))
    }
    return seen.get(slug)!
  }
}

// How wet the game looks right now. Null for indoor courts, or when there's no forecast for that day.
export async function rainFor(b: RainBooking, forecast = forecastCache()): Promise<{ pct: number; at: string; days: WxDay[] } | null> {
  const slug = b.courts?.venue_slug
  if (!slug || b.courts?.is_indoor !== false) return null
  const days = await forecast(slug)
  const day = days?.find(d => d.date === b.date)
  const r = day ? gameRain(day.hours, b.start_time.slice(0, 5), b.duration_minutes ?? 90) : null
  return r && days ? { ...r, days } : null
}

export function dryDayFor(b: RainBooking, days: WxDay[]): string | null {
  return dryDay(days, b.date, b.start_time.slice(0, 5), b.duration_minutes ?? 90)
}

// Does this club refund rain cancellations in full? On by default; null before the 073 change.
export async function rainRefundOn(admin: any, slug: string | null | undefined): Promise<boolean | null> {
  if (!slug) return true
  const { data, error } = await admin.from('cancellation_rules').select('rain_refund').eq('venue_slug', slug).maybeSingle()
  if (error) return null
  return data ? data.rain_refund !== false : true
}

export async function alertRow(admin: any, bookingId: string): Promise<{ choice: string | null; rain_pct: number } | null | undefined> {
  const { data, error } = await admin.from('rain_alerts').select('choice, rain_pct').eq('booking_id', bookingId).maybeSingle()
  return error ? undefined : data
}

export async function setChoice(admin: any, bookingId: string, choice: 'keep' | 'indoor' | 'moved' | 'cancelled', pct: number): Promise<void> {
  const now = new Date().toISOString()
  const { data } = await admin.from('rain_alerts').update({ choice, chosen_at: now }).eq('booking_id', bookingId).select('booking_id')
  if (!data?.length) await admin.from('rain_alerts').insert({ booking_id: bookingId, rain_pct: pct, first_sent_at: now, choice, chosen_at: now })
}

// The booker and everyone on a share.
export async function gamePeople(admin: any, b: { id: string; user_id: string | null }): Promise<string[]> {
  const { data } = await admin.from('booking_splits').select('user_id').eq('booking_id', b.id).in('status', ['pending', 'paid'])
  return Array.from(new Set([b.user_id, ...((data ?? []) as any[]).map(s => s.user_id)].filter(Boolean))) as string[]
}

// An indoor court at the same club that is free for the whole game.
export async function freeIndoorCourt(admin: any, b: RainBooking): Promise<{ id: string; name: string } | null> {
  const slug = b.courts?.venue_slug
  if (!slug) return null
  const { data: courts } = await admin.from('courts').select('id, name').eq('venue_slug', slug).eq('is_indoor', true).eq('is_active', true).order('name')
  if (!courts?.length) return null
  const end = b.end_time ?? b.start_time
  const { data: busy } = await admin.from('bookings').select('court_id, start_time, end_time')
    .in('court_id', (courts as any[]).map(c => c.id)).eq('date', b.date).in('status', ['pending', 'confirmed', 'blocked'])
    .lt('start_time', end).gt('end_time', b.start_time)
  const taken = new Set(((busy ?? []) as any[]).map(x => x.court_id))
  return (courts as any[]).find(c => !taken.has(c.id)) ?? null
}

async function bookerName(admin: any, userId: string | null): Promise<string> {
  if (!userId) return 'The booker'
  const { data } = await admin.from('profiles').select('nickname, full_name').eq('id', userId).maybeSingle()
  return ((data?.nickname ?? data?.full_name ?? '') as string).trim().split(' ')[0] || 'The booker'
}

// The 15-minute job: outdoor games in the next 30 hours with rain likely get an alert (and a second one 3 hours before).
export async function rainJobs(admin: any): Promise<number | null> {
  const probe = await admin.from('rain_alerts').select('booking_id').limit(1)
  if (probe.error) return null
  const today = new Date()
  const from = new Date(today.getTime() - 86400000).toISOString().slice(0, 10)
  const to = new Date(today.getTime() + 3 * 86400000).toISOString().slice(0, 10)
  const { data: rows } = await allRows(admin.from('bookings').select(RAIN_BOOKING_COLS).eq('status', 'confirmed').not('user_id', 'is', null).gte('date', from).lte('date', to))
  const outdoor = ((rows ?? []) as RainBooking[]).filter(b => b.courts?.is_indoor === false)
  if (!outdoor.length) return 0
  const sent: any[] = [] // in parts: a few hundred ids at once would make the address too long to send
  for (let k = 0; k < outdoor.length; k += 150) sent.push(...((await admin.from('rain_alerts').select('booking_id, first_sent_at, second_sent_at, choice').in('booking_id', outdoor.slice(k, k + 150).map(b => b.id))).data ?? []))
  const state = new Map(sent.map(r => [r.booking_id, r]))
  const forecast = forecastCache()
  let count = 0
  for (const b of outdoor) {
    const hoursUntil = hoursUntilBooking(b.date, b.start_time, b.courts?.venue_slug)
    const s = state.get(b.id)
    const due = alertDue(hoursUntil, { firstSentHoursAgo: s ? (Date.now() - Date.parse(s.first_sent_at)) / 3600000 : null, secondSent: !!s?.second_sent_at, choice: s?.choice ?? null })
    if (!due) continue
    const r = await rainFor(b, forecast)
    if (!r || r.pct < RAIN_ALERT) continue
    const when = fmtHour(r.at), court = b.courts?.name ?? 'your court'
    const { date: today } = venueClock(b.courts?.venue_slug ?? '', Date.now()), whose = b.date === today ? "today's game" : 'your game tomorrow'
    const title = due === 'first' ? `Rain likely for ${whose}` : 'Still looking wet for your game'
    const body = `${r.pct}% chance at ${when} on ${court} (outdoor). Tap to move indoors, pick a drier time or cancel.`
    // Claim the slot first, so two overlapping runs can't both send.
    if (due === 'first') {
      const { error } = await admin.from('rain_alerts').insert({ booking_id: b.id, rain_pct: r.pct })
      if (error) continue
    } else {
      const { data: claimed } = await admin.from('rain_alerts').update({ second_sent_at: new Date().toISOString(), rain_pct: r.pct }).eq('booking_id', b.id).is('second_sent_at', null).select('booking_id')
      if (!claimed?.length) continue
    }
    const people = await gamePeople(admin, b)
    for (const id of people) await sendPushToUser(admin, id, { title, body, url: `/rain/${b.id}` }).catch(() => {})
    if (people.length) await admin.from('notifications').insert(people.map(user_id => ({ user_id, type: withLink('rain_alert', `/rain/${b.id}`), message: `${title}: ${body}` })))
    if (due === 'first') await postUpdate(admin, b.id, `Rain is likely at ${when} (${r.pct}%). ${await bookerName(admin, b.user_id)} can move the game indoors, pick a drier time or cancel.`)
    count++
  }
  return count
}
