import { createAdminClient } from '@/lib/supabase-admin'
import { ownerClubs } from '@/lib/owner-clubs'
import { getVenue } from '@/lib/venues'
import { currencyForVenueSlug } from '@/lib/currency'
import { venueClock } from '@/lib/today'
import { loadCostsFor } from '@/lib/running-costs-server'
import { mapUnpaidShares, unpaidSharesQuery } from '@/lib/unpaid-shares'
import { summariseUnpaidShares } from '@/lib/money-demand'
import { loadSuggestions, moneySign } from '@/lib/insights-server'
import { ideaLine } from '@/lib/insights'
import { computeMoneyHome, type MoneyBooking, type MoneyGift } from '@/lib/money-home'
import { modesFor } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'
import { splitOn } from '@/lib/club-access'
import MoneyHome from '@/components/admin/MoneyHome'
import PlayerPageNotice from '@/components/admin/PlayerPageNotice'
import { PLAYER_PAGES } from '@/lib/club-guard'

export const metadata = { title: 'Your money' }
export const dynamic = 'force-dynamic'

// Every booking row from the first of last month (pages of 1000, so a busy club is never cut short).
async function loadBookings(admin: any, courtIds: string[], from: string): Promise<MoneyBooking[]> {
  if (!courtIds.length) return []
  const rows: MoneyBooking[] = []
  for (let page = 0; page < 50; page++) {
    const { data, error } = await admin.from('bookings').select('id, date, status, price_nzd, gift_cents, coach_id')
      .in('court_id', courtIds).gte('date', from).in('status', ['confirmed', 'completed']).order('id').range(page * 1000, page * 1000 + 999)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  return rows
}

export default async function MoneyPage({ searchParams }: { searchParams?: { venue?: string; player?: string } }) {
  const admin = createAdminClient() as any
  // Owners only (others are sent to Today), for the clubs they cover.
  const { clubs, slug } = await ownerClubs(admin, searchParams?.venue)
  const nowMs = Date.now()
  const today = venueClock(slug, nowMs).date
  const [y, m] = today.slice(0, 7).split('-').map(Number)
  const prevFrom = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`
  const currency = currencyForVenueSlug(slug)

  const { data: courtRows } = await admin.from('courts').select('id').eq('venue_slug', slug)
  const courtIds = ((courtRows ?? []) as any[]).map(c => c.id as string)
  const [bookings, giftRes, costs, unpaidRes, idea] = await Promise.all([
    loadBookings(admin, courtIds, prevFrom),
    admin.from('gift_cards').select('paid_at, amount_cents').eq('venue_slug', slug).neq('status', 'cancelled').not('paid_at', 'is', null).gte('paid_at', prevFrom),
    loadCostsFor(admin, [slug]),
    unpaidSharesQuery(admin, { venueSlug: slug }),
    loadSuggestions(admin, slug, nowMs).then(s => (s.suggestions[0] ? ideaLine(s.suggestions[0], moneySign(currency)) : null)).catch(() => null),
  ])
  const gifts: MoneyGift[] = giftRes.error ? [] : (giftRes.data ?? [])
  const monthly = costs?.[slug]?.monthly ?? null
  const home = computeMoneyHome({ today, bookings, gifts, monthlyCosts: monthly })
  const owed = summariseUnpaidShares(mapUnpaidShares(unpaidRes.data), slug, nowMs)
  const role = 'admin'

  const playerPath = searchParams?.player && PLAYER_PAGES[searchParams.player] ? searchParams.player : null
  return (
    <>
    {playerPath && <div className="w-full max-w-[980px] mx-auto"><PlayerPageNotice path={playerPath} name={PLAYER_PAGES[playerPath]} mode="Owner" /></div>}
    <MoneyHome
      clubs={clubs} venueSlug={slug} clubName={getVenue(slug).name} currency={currency} home={home}
      owed={{ count: owed.count, total: owed.total }} idea={idea}
      mode={currentMode(role)} modes={modesFor(role, splitOn())}
    />
    </>
  )
}
