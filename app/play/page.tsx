import { holdLeft } from '@/lib/unpaid-hold'
import { bookerShareCents } from '@/lib/share-rules'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'
import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { getVenue } from '@/lib/venues'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { venueClock } from '@/lib/today'
import { fmtClock } from '@/lib/clock'
import { isDeleted } from '@/lib/deleted'
import PlayOpening, { type NextGame } from '@/components/play/PlayOpening'

export const metadata = { title: "Let's play" }
export const dynamic = 'force-dynamic'

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const first = (p: any) => (isDeleted(p) ? null : (p?.nickname || p?.full_name?.split(' ')[0] || null))

// The player's opening page: LET'S PLAY on a glowing court, and their next game (with a live countdown) at the
// bottom, which leads to Home. With nothing booked, the button books a court.
export default async function PlayPage() {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect('/auth/login')
  const me = session.user.id
  const admin = createAdminClient() as any
  const { data: profile } = await admin.from('profiles').select('full_name, nickname, avatar_url, home_venue_slug, onboarding_completed').eq('id', me).maybeSingle()
  // Same rule as the rest of the app: someone who hasn't finished joining goes back to the joining questions.
  if (profile && !profile.onboarding_completed) redirect('/onboarding')
  const today = venueClock(profile?.home_venue_slug ?? 'auckland-takapuna', Date.now()).date

  const cols = 'id, date, start_time, end_time, status, user_id, price_nzd, payment_method, stripe_payment_id, pay_by, created_at, courts(name, venue_slug)'
  const [{ data: own }, { data: shared }] = await Promise.all([
    admin.from('bookings').select(cols).eq('user_id', me).in('status', ['confirmed', 'pending']).gte('date', today).order('date').order('start_time').limit(10),
    admin.from('booking_splits').select(`bookings!inner(${cols})`).eq('user_id', me).neq('status', 'declined').gte('bookings.date', today).in('bookings.status', ['confirmed', 'pending']).limit(20),
  ])
  const nowMs = Date.now()
  const games = [...((own ?? []) as any[]), ...((shared ?? []) as any[]).map(s => s.bookings)].filter(Boolean)
    .map(b => ({ b, start: venueInstant(b.date, b.start_time, timezoneForVenueSlug(b.courts?.venue_slug)).getTime(), end: venueInstant(b.date, b.end_time ?? b.start_time, timezoneForVenueSlug(b.courts?.venue_slug)).getTime() }))
    .filter(g => g.end > nowMs)
    .sort((x, y) => x.start - y.start)
  let next: NextGame | null = null
  if (games[0]) {
    const { b, start } = games[0]
    const { data: splits } = await admin.from('booking_splits').select('user_id, status').eq('booking_id', b.id).not('user_id', 'is', null)
    const playerIds = Array.from(new Set([b.user_id, ...((splits ?? []) as any[]).filter(s => s.status !== 'declined' && s.status !== 'cancelled').map(s => s.user_id)].filter(Boolean))) as string[]
    const { data: ps } = await admin.from('profiles').select('id, full_name, nickname, deleted_at').in('id', playerIds)
    const others = ((ps ?? []) as any[]).filter(p => p.id !== me).map(first).filter(Boolean) as string[]
    const slug = b.courts?.venue_slug ?? ''
    const venueToday = slug ? venueClock(slug, nowMs).date : today
    const [y, m, d] = String(b.date).split('-').map(Number)
    const tomorrow = new Date(Date.UTC(...(venueToday.split('-').map(Number) as [number, number, number])) + 86400000).toISOString().slice(0, 10)
    const hour = Number(String(b.start_time).slice(0, 2))
    const when = b.date === venueToday ? (hour >= 17 ? 'TONIGHT' : 'TODAY') : b.date === tomorrow ? 'TOMORROW' : `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`
    const spots = Math.max(0, 4 - playerIds.length)
    // Their own booking whose payment didn't finish: Home says so, with the way to finish it, instead of "Let's play".
    const hold = b.user_id === me ? holdLeft(b, nowMs) : null
    const shares = ((splits ?? []) as any[]).filter(s => s.status !== 'declined' && s.status !== 'cancelled').length
    const owe = hold ? formatPrice(bookerShareCents(Number(b.price_nzd) || 0, shares + 1) / 100, currencyForVenueSlug(slug)) : null
    next = {
      ...(hold ? { unpaid: { minutes: hold.minutes, amount: owe as string, bookingId: b.id } } : {}),
      startsAt: start,
      line: `${when} AT ${fmtClock(b.start_time).toUpperCase()}`,
      court: String(b.courts?.name ?? 'Court').replace(/^court\s*/i, '') || '1',
      club: slug ? getVenue(slug).name.replace(/^Pacific Padel\s+/i, '') : '',
      with: others.length ? `with ${others.slice(0, 2).join(' & ')}${others.length > 2 ? ` +${others.length - 2}` : ''}${spots ? ` + ${spots} ${spots === 1 ? 'spot' : 'spots'}` : ''}` : spots ? `${spots} ${spots === 1 ? 'spot' : 'spots'} to fill` : '',
    }
  }
  const hourNow = Number(venueClock(profile?.home_venue_slug ?? 'auckland-takapuna', nowMs).hour)
  const hello = `${hourNow < 12 ? 'MORNING' : hourNow < 17 ? 'AFTERNOON' : 'EVENING'}${first(profile) ? `, ${String(first(profile)).toUpperCase()}` : ''}`
  return <PlayOpening next={next} hello={hello} name={profile?.full_name ?? null} photo={profile?.avatar_url ?? null} />
}
