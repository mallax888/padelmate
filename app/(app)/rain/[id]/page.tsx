import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { getVenue } from '@/lib/venues'
import { currencyForVenueSlug } from '@/lib/currency'
import { venueClock } from '@/lib/today'
import { RAIN_FREE } from '@/lib/rain'
import { RAIN_BOOKING_COLS, alertRow, dryDayFor, freeIndoorCourt, gamePeople, rainFor, rainRefundOn, type RainBooking } from '@/lib/rain-server'
import RainOptions from '@/components/rain/RainOptions'

export const metadata = { title: 'Rain on your game' }
export const dynamic = 'force-dynamic'

// What a rain alert opens: how wet the game looks, and the booker's choices (move indoors, a drier time, cancel, keep).
export default async function RainPage({ params }: { params: { id: string } }) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) redirect(`/auth/login?next=/rain/${params.id}`)
  const admin = createAdminClient() as any
  const { data: row } = await admin.from('bookings').select(RAIN_BOOKING_COLS).eq('id', params.id).maybeSingle()
  const b = row as RainBooking | null
  if (!b || !(await gamePeople(admin, b)).includes(session.user.id)) redirect('/home')

  const venue = b.courts?.venue_slug ? getVenue(b.courts.venue_slug) : null
  const outdoor = b.courts?.is_indoor === false
  const wet = b.status === 'confirmed' && outdoor ? await rainFor(b) : null
  const likely = !!wet && wet.pct >= RAIN_FREE
  const isHost = b.user_id === session.user.id
  const [indoor, refund, alert, host] = await Promise.all([
    likely && isHost ? freeIndoorCourt(admin, b) : null,
    rainRefundOn(admin, b.courts?.venue_slug),
    alertRow(admin, b.id),
    admin.from('profiles').select('nickname, full_name').eq('id', b.user_id).maybeSingle(),
  ])
  const hostName = ((host?.data?.nickname ?? host?.data?.full_name ?? '') as string).trim().split(' ')[0] || 'The booker'
  const day = wet?.days.find(d => d.date === b.date)
  return (
    <RainOptions
      booking={{ id: b.id, courtId: b.court_id, date: b.date, start: b.start_time.slice(0, 5), duration: b.duration_minutes ?? 90, court: b.courts?.name ?? 'Court', status: b.status }}
      venueName={venue?.name ?? ''}
      outdoor={outdoor}
      rain={wet ? { pct: wet.pct, at: wet.at, hours: (day?.hours ?? []).filter(h => { const hh = parseInt(h.time, 10), s = parseInt(b.start_time, 10); return hh >= s - 1 && hh <= s + 2 }) } : null}
      likely={likely}
      isHost={isHost}
      hostName={hostName}
      indoor={indoor}
      dryDate={wet ? dryDayFor(b, wet.days) : null}
      refundOn={refund !== false}
      choice={alert?.choice ?? null}
      currency={currencyForVenueSlug(b.courts?.venue_slug)}
      today={venueClock(b.courts?.venue_slug ?? 'auckland-takapuna', Date.now()).date}
    />
  )
}
