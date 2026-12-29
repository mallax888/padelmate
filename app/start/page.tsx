import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin, splitOn } from '@/lib/club-access'
import { ADMIN_HOME, VIEW_COOKIE, homePathFor, isAdminView, isOwnerRole, modesFor, resolveViewMode, type ViewMode } from '@/lib/view-mode'
import { COVER_SKIP_COOKIE } from '@/lib/cover'
import { VENUES } from '@/lib/venues'
import { covers } from '@/lib/team'
import { venueClock } from '@/lib/today'
import { fmtClock } from '@/lib/clock'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { computeMoneyTab, rangesFor, type TabBooking } from '@/lib/money-tab'
import CoverPicker from '@/components/cover/CoverPicker'
import { allRows } from '@/lib/paged'

export const metadata = { title: 'Welcome' }
export const dynamic = 'force-dynamic'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dayOf = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return DAYS[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()] }

// The cover page: Player, Manager or Owner, each with one live line, then into the app.
export default async function StartPage() {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) redirect('/auth/login')
  const caller = await loadTeamCaller()
  if (!caller) redirect('/auth/login')
  const modes = modesFor(caller.role, splitOn())
  if (modes.length < 2) redirect(homePathFor(resolveViewMode(caller.role, cookies().get(VIEW_COOKIE)?.value, splitOn())))
  const admin = createAdminClient() as any
  const club = caller.reach.venueSlug ?? caller.homeVenueSlug ?? VENUES.find(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug }))?.slug ?? null
  const today = club ? venueClock(club, Date.now()).date : new Date().toISOString().slice(0, 10)
  const lines: Partial<Record<ViewMode, string>> = {}

  // Player: your next game.
  if (modes.includes('player')) {
    const [{ data: own }, { data: shared }] = await Promise.all([
      admin.from('bookings').select('date, start_time').eq('user_id', caller.id).in('status', ['confirmed', 'pending']).gte('date', today).order('date').order('start_time').limit(1),
      admin.from('booking_splits').select('bookings!inner(date, start_time, status)').eq('user_id', caller.id).neq('status', 'declined').gte('bookings.date', today).in('bookings.status', ['confirmed', 'pending']).limit(20),
    ])
    const all = [...((own ?? []) as any[]), ...((shared ?? []) as any[]).map(s => s.bookings)].filter(Boolean).sort((a, b) => `${a.date}${a.start_time}`.localeCompare(`${b.date}${b.start_time}`))
    const next = all[0]
    lines.player = next ? `Next game · ${next.date === today ? 'Today' : dayOf(next.date)} ${fmtClock(next.start_time)}` : 'No game booked yet'
  }
  // Manager and Owner: today's games, and (owners only) this week's takings, the same number as Money.
  if (club) {
    const { data: courts } = await admin.from('courts').select('id').eq('venue_slug', club).eq('is_active', true)
    const ids = ((courts ?? []) as any[]).map(c => c.id)
    if (ids.length) {
      const { count } = await admin.from('bookings').select('id', { count: 'exact', head: true }).in('court_id', ids).eq('date', today).in('status', ['confirmed', 'completed'])
      lines.manager = `Today · ${count ?? 0} ${count === 1 ? 'game' : 'games'}`
      if (isOwnerRole(caller.role)) {
        const { range } = rangesFor('week', today)
        const { data: rows } = await allRows(admin.from('bookings')
          .select('id, date, status, price_nzd, payment_method, refund_cents, start_time, end_time, coach_id, regular_id, offer_id, notes, user_id')
          .in('court_id', ids).gte('date', range.from).lte('date', today).in('status', ['confirmed', 'completed']))
        const tab = computeMoneyTab({ period: 'week', today, bookings: (rows ?? []) as TabBooking[], openPlay: new Set(), viaLink: new Set(), capacity: {}, monthlyCosts: null })
        lines.owner = `This week · ${formatPrice(tab.money, currencyForVenueSlug(club))}`
      }
    }
  }
  // Back goes to the side they were last on (or their own side, the first time), so this page is never a dead end.
  const remembered = cookies().get(VIEW_COOKIE)?.value
  const was = resolveViewMode(caller.role, remembered, splitOn())
  const back = isAdminView(remembered, isPlatformAdmin(caller)) ? ADMIN_HOME : homePathFor(was)
  return <CoverPicker modes={modes} lines={lines} me={{ id: caller.id, name: caller.name }} back={back} last={remembered === was ? was : null} skip={cookies().get(COVER_SKIP_COOKIE)?.value === '1'} />
}
