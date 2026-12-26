import { readBusyDays } from '@/lib/court-busy'
import { loadVenueSettings, weekFor } from '@/lib/venue-settings'
import { dayHours } from '@/lib/venue-hours'
import { venueClock } from '@/lib/today'
import { getVenue } from '@/lib/venues'
import { fitsCount, freeLine, freeSlotsLeft, gamesLine, tournamentLine, type GameFit } from '@/lib/new-player-home'

export type NoGameHome = {
  club: { name: string; line: string } | null
  games: string
  tournament: { href: string; line: string }
  brandNew: boolean
}

// The facts for Home when there's no game booked (lib/new-player-home.ts). Every read is best effort: a fact that
// can't be worked out falls back to plain words, never to a wrong number.
export async function loadNoGameHome(supabase: any, o: { userId: string; homeSlug: string | null; rating: number | null; nowMs: number; openGames: GameFit[]; hasBookings: boolean }): Promise<NoGameHome> {
  const slug = o.homeSlug
  let club: NoGameHome['club'] = null
  let tournament: NoGameHome['tournament'] = { href: '/tournaments', line: tournamentLine(null) }
  try {
    if (slug) {
      const today = venueClock(slug, o.nowMs)
      const [{ data: courts }, settings] = await Promise.all([
        supabase.from('courts').select('id').eq('venue_slug', slug).eq('is_active', true),
        loadVenueSettings(supabase),
      ])
      const ids = ((courts ?? []) as any[]).map(c => c.id)
      const day = dayHours(weekFor(settings, slug), today.date)
      const busy = ids.length && day ? await readBusyDays(supabase, ids, [today.date]) : []
      club = { name: getVenue(slug).name, line: ids.length ? freeLine(ids.length, freeSlotsLeft(ids, busy, day, today.minutes), !day) : 'Courts coming soon' }
    }
  } catch { club = slug ? { name: getVenue(slug).name, line: 'See free times and book' } : null }
  try {
    const today = venueClock(slug ?? 'auckland-takapuna', o.nowMs).date
    let q = supabase.from('tournaments').select('id, name, date, max_players').eq('signup_open', true).eq('status', 'draft').gte('date', today).order('date').limit(1)
    if (slug) q = q.eq('venue_slug', slug)
    const { data: t } = await q.maybeSingle()
    if (t) {
      const { count } = await supabase.from('tournament_players').select('id', { count: 'exact', head: true }).eq('tournament_id', t.id)
      tournament = { href: `/tournaments/${t.id}`, line: tournamentLine({ name: t.name, spotsLeft: t.max_players ? t.max_players - (count ?? 0) : null }) }
    }
  } catch { /* plain words */ }
  let brandNew = !o.hasBookings
  if (brandNew) {
    try {
      const [{ count: shares }, { count: joined }] = await Promise.all([
        supabase.from('booking_splits').select('id', { count: 'exact', head: true }).eq('user_id', o.userId),
        supabase.from('open_match_players').select('id', { count: 'exact', head: true }).eq('player_id', o.userId).eq('status', 'accepted'),
      ])
      brandNew = !shares && !joined
    } catch { /* keep */ }
  }
  return { club, games: gamesLine(fitsCount(o.openGames, o.rating)), tournament, brandNew }
}
