import { gameCountriesFromRequest } from '@/lib/your-area-server'
import { inCountries } from '@/lib/your-area'
import { keepClubAccountsOut } from '@/lib/club-guard'
import { claimToConfirm, gameToRecord } from '@/lib/results-server'
import { venueClock } from '@/lib/today'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { runningIdea } from '@/lib/ideas'
import { loadClubIdeas } from '@/lib/ideas-server'
import { createServerClient } from '@/lib/supabase-server'
import { loadOpenOffers } from '@/lib/offers'
import { loadNotices } from '@/lib/announcements-server'
import { ageLabel } from '@/lib/announcements'
import { createAdminClient } from '@/lib/supabase-admin'
import { VENUES } from '@/lib/venues'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { rankForYou, type GameLite } from '@/lib/matchmaking'
import { comingUp, distinctPeople, monthSummary, nextGame, savedLast30, shareSummary, startsAtMs, usualDay, usualOf, type HomeBooking } from '@/lib/home-rules'
import HomeView from '@/components/home/HomeView'
import { loadRenewal } from '@/lib/plan-renewal-server'
import { loadNoGameHome } from '@/lib/new-player-home-server'
import { giftClubsOff } from '@/lib/gift-cards-server'
import { syncClubs } from '@/lib/clubs-sync'
import { getVenue } from '@/lib/venues'
import { modesFor } from '@/lib/view-mode'
import { splitOn } from '@/lib/club-access'

export const metadata = { title: 'Home' }

// The first screen a player sees: what is coming up, one tap to book their usual, and the games
// and deals that suit them. Everything here is read-only; each card links to where it is done.
export default async function HomePage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/home')
  const { data: { session } } = await supabase.auth.getSession()
  const userId = session!.user.id
  const nowMs = Date.now()

  const [{ data: bookingRows }, { data: profile }] = await Promise.all([
    supabase.from('bookings').select('*, courts(*)').eq('user_id', userId).order('date', { ascending: true }).order('start_time', { ascending: true }),
    supabase.from('profiles').select('full_name, nickname, home_venue_slug, skill_rating, role, membership_tier').eq('id', userId).maybeSingle(),
  ])
  const allBookings = ((bookingRows ?? []) as any[]) as (HomeBooking & Record<string, any>)[]
  // Games at more than one club: a picker to see one club's (the next game, what's coming up, the numbers).
  const firstUpcoming = nextGame(allBookings, nowMs)
  const comingClubs = Array.from(new Set([firstUpcoming, ...comingUp(allBookings, firstUpcoming, nowMs)].map(b => b?.courts?.venue_slug).filter((x): x is string => !!x)))
  const asked = typeof searchParams?.club === 'string' ? searchParams.club : null
  const clubFilter = asked && comingClubs.includes(asked) ? asked : null
  const bookings = clubFilter ? allBookings.filter(b => b.courts?.venue_slug === clubFilter) : allBookings
  const clubChoices = comingClubs.length > 1 ? comingClubs.map(slug => ({ slug, name: getVenue(slug).name })) : null
  const roleTag = modesFor((profile as any)?.role, splitOn()).length > 1 ? 'Player' : null
  const next = nextGame(bookings, nowMs)
  const usual = usualOf(bookings, nowMs)
  const usualOn = usual ? usualDay(usual, allBookings, nowMs) : null
  const saved = savedLast30(bookings, nowMs)
  const later = comingUp(bookings, next, nowMs)
  // Already told us to keep the game after a rain alert? (database 073; quietly no before it's run)
  const rainKept = next?.courts?.is_indoor === false
    ? ((await (createAdminClient() as any).from('rain_alerts').select('choice').eq('booking_id', next.id).maybeSingle())?.data?.choice === 'keep')
    : false

  // Who has paid their share of the next game (only the booker can read these rows).
  let shares = { paid: [] as string[], waiting: [] as string[], guests: [] as string[] }
  if (next) {
    const { data: rows } = await supabase
      .from('booking_splits')
      .select('status, amount_nzd, user_id, profiles!booking_splits_user_id_fkey(nickname, full_name)')
      .eq('booking_id', next.id)
      .eq('invited_by', userId)
    shares = shareSummary(((rows ?? []) as any[]).map(r => ({
      status: r.status as string, name: (r.profiles?.nickname ?? r.profiles?.full_name?.split(' ')[0] ?? 'A friend') as string,
      free: r.status === 'paid' && Number(r.amount_nzd) === 0, claimed: !!r.user_id,
    })))
  }

  // Who they have shared a court with: friends who joined their bookings, and the others in the open games they played.
  const [{ data: paidSplits }, { data: myGames }] = await Promise.all([
    supabase.from('booking_splits').select('user_id').eq('invited_by', userId).eq('status', 'paid'),
    supabase.from('open_match_players').select('match_id').eq('player_id', userId).eq('status', 'accepted'),
  ])
  const matchIds = ((myGames ?? []) as any[]).map(r => r.match_id).filter(Boolean) as string[]
  const { data: mates } = matchIds.length
    ? await supabase.from('open_match_players').select('player_id').in('match_id', matchIds).eq('status', 'accepted')
    : { data: [] as any[] }
  const people = distinctPeople([...((paidSplits ?? []) as any[]).map(r => r.user_id), ...((mates ?? []) as any[]).map(r => r.player_id)], userId)

  // Games that fit this player's level, evenly matched first, home club ahead of the rest.
  const homeSlug: string | null = (profile as any)?.home_venue_slug ?? null
  const rating = (profile as any)?.skill_rating
  const viewerRating = rating !== null && rating !== undefined && Number.isFinite(Number(rating)) ? Number(rating) : null
  const cutoff = new Date(nowMs - 24 * 3600 * 1000).toISOString().slice(0, 10)
  const { data: matchRows } = await supabase
    .from('open_matches')
    .select('*, courts(name, type), open_match_players(id, player_id, status, profiles!player_id(id, skill_rating))')
    .eq('visibility', 'public').in('status', ['open', 'full']).gte('date', cutoff)
    .order('date', { ascending: true }).order('start_time', { ascending: true })
  // In your country, and the one you're in now.
  const countries = gameCountriesFromRequest(homeSlug)
  const openGames = ((matchRows ?? []) as any[]).filter(m => inCountries(m.venue_slug, countries)).map(m => {
    const players = (m.open_match_players ?? []) as any[]
    const accepted = players.filter(p => p.status === 'accepted')
    return {
      id: m.id, date: m.date, start_time: m.start_time, venue_slug: m.venue_slug, court: (m.courts?.name ?? null) as string | null, skill_min: Number(m.skill_min), skill_max: Number(m.skill_max),
      spotsLeft: m.spots_total - accepted.length, spotsTotal: m.spots_total, filled: accepted.length,
      ratings: accepted.map(p => Number(p.profiles?.skill_rating)).filter(r => Number.isFinite(r)),
      mine: m.organizer_id === userId || players.some(p => p.player_id === userId),
    } as GameLite & { spotsTotal: number; filled: number; court: string | null }
  })
  const games = rankForYou(openGames, viewerRating, homeSlug, 3)
  // No game booked: the club, games and tournaments to start from (lib/new-player-home.ts).
  const noGame = next ? null : await loadNoGameHome(supabase, { userId, homeSlug, rating: viewerRating, nowMs, openGames, hasBookings: allBookings.length > 0 }).catch(() => null)

  // A deal open right now: at the home club if there is one, else the newest.
  const offers = await loadOpenOffers(supabase as any, nowMs)
  const mineOffers = offers.filter(o => o.venue_slug === homeSlug)
  const offer = (mineOffers.length ? mineOffers : offers).slice().sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0] ?? null

  const tz = timezoneForVenueSlug(homeSlug ?? next?.courts?.venue_slug ?? VENUES[0].slug)
  const localToday = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(nowMs))
  const m = monthSummary(bookings, nowMs, localToday)
  const coming = bookings.filter(b => b.status === 'confirmed' && startsAtMs(b) > nowMs).length
  const month = m.games > 0 || m.weeks > 0 || people > 0 ? { games: m.games, people, weeks: m.weeks, coming } : null
  // Every day with a game on it, for the dots in This week (not only the few listed under Coming up).
  const gameDays = bookings.filter(b => b.status === 'confirmed' || b.status === 'completed').map(b => b.date)
  const member = !!(profile as any)?.membership_tier && (profile as any).membership_tier !== 'casual'
  const first = ((profile as any)?.nickname ?? (profile as any)?.full_name ?? '').toString().split(' ')[0] || null
  const notices = (await loadNotices(createAdminClient() as any, homeSlug, nowMs)).map(n => ({ id: n.id, club: VENUES.find(v => v.slug === n.venue_slug)?.name ?? 'your club', title: n.title, body: n.body, age: ageLabel(n.created_at, nowMs) }))
  const giftsOff = await giftClubsOff(createAdminClient())
  // The Christmas card is for the player's own club: their home club, else the club of their next game. When that club
  // has gift cards switched off, there's no card. (A player with neither still sees it, for any club that sells them.)
  const giftClub = homeSlug ?? next?.courts?.venue_slug ?? null
  const giftsOn = giftClub ? !giftsOff.has(giftClub) : giftsOff.size < VENUES.length
  // Bring a friend (Ideas), while the player's home club runs it.
  const friendIdea = homeSlug ? runningIdea(await loadClubIdeas(createAdminClient() as any, [homeSlug]), homeSlug, 'bring_friend', venueClock(homeSlug, nowMs).date) : null
  const bringFriend = friendIdea && homeSlug
    ? { userId, slug: homeSlug, club: VENUES.find(v => v.slug === homeSlug)?.name ?? 'your club', credit: formatPrice(friendIdea.settings.credit ?? 10, currencyForVenueSlug(homeSlug)) }
    : null
  // "Who won?": a game that needs a result, and any result another player sent this player to confirm.
  const resultsAdmin = createAdminClient() as any
  const [whoWon, toConfirm] = await Promise.all([gameToRecord(resultsAdmin, userId, nowMs).catch(() => null), claimToConfirm(resultsAdmin, userId).catch(() => null)])
  // A paid plan in its last week, or one that ran out in the last week: one line offering another month.
  const renewal = await loadRenewal(resultsAdmin, { userId, tier: (profile as any)?.membership_tier, home: homeSlug }, nowMs).catch(() => null)
  return <HomeView renewal={renewal} gameDays={gameDays} member={member} usualOn={usualOn} noGame={noGame} rainKept={rainKept} whoWon={whoWon} toConfirm={toConfirm} bringFriend={bringFriend} roleTag={roleTag} clubChoices={clubChoices} clubFilter={clubFilter} giftsOn={giftsOn} giftName={giftClub ? (VENUES.find(v => v.slug === giftClub)?.name ?? null) : null} notices={notices} name={first} fullName={((profile as any)?.full_name ?? '').toString() || null} homeSlug={homeSlug} tz={tz} nowMs={nowMs} next={next as any} shares={shares} usual={usual} games={games as any} offer={offer as any} saved={saved} month={month} later={later as any} />
}
