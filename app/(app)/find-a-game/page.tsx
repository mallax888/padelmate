import { keepClubAccountsOut } from '@/lib/club-guard'
import { createServerClient } from '@/lib/supabase-server'
import FindGameList from '@/components/matches/FindGameList'
import { createAdminClient } from '@/lib/supabase-admin'
import OpenPlayAlerts from '@/components/matches/OpenPlayAlerts'
import { loadMatchCounts } from '@/lib/matchmaking-server'
import PlayHero from '@/components/findgame/PlayHero'
import { gameCountriesFromRequest } from '@/lib/your-area-server'
import { inCountries } from '@/lib/your-area'
import { waitingGame } from '@/lib/find-game-server'

export const metadata = { title: 'Play' }

export default async function FindGamePage() {
  const supabase = createServerClient()
  await keepClubAccountsOut(supabase, '/find-a-game')
  const { data: { session } } = await supabase.auth.getSession()

  // This runs on the server, which has no idea what timezone the visitor is
  // in, so "today" can't be computed precisely here the way it can in a
  // client component. Querying from yesterday (server's UTC date) errs
  // toward occasionally showing an already-started match rather than
  // hiding a currently-open one for venues ahead of UTC (all of NZ/AU/SA).
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const { data: allMatches } = await supabase
    .from('open_matches')
    .select(`
      *,
      courts(name, type),
      open_match_players(id, player_id, status, profiles!player_id(id, full_name, nickname, skill_rating, skill_level, avatar_url))
    `)
    .eq('visibility', 'public')
    .in('status', ['open', 'full'])
    .gte('date', cutoff)
    .order('date', { ascending: true })
    .order('start_time', { ascending: true })

  // The viewer's own rating and home club, so the list can say which games suit
  // them. Either can be null (never rated, no home club), and then the matching
  // controls aren't offered.
  const { data: me } = session
    ? await supabase.from('profiles').select('skill_rating, home_venue_slug').eq('id', session.user.id).maybeSingle()
    : { data: null }
  // Games in your country (and the one you're in now). One you started or asked to join always shows.
  const countries = gameCountriesFromRequest(me?.home_venue_slug ?? null), uid = session?.user?.id
  const matches = ((allMatches ?? []) as any[]).filter(m => inCountries(m.venue_slug, countries) || m.organizer_id === uid || (m.open_match_players ?? []).some((p: any) => p.player_id === uid))
  const viewerRating = me?.skill_rating !== null && me?.skill_rating !== undefined && Number.isFinite(Number(me.skill_rating))
    ? Number(me.skill_rating)
    : null

  // How many matches the viewer and the players in these games have recorded, so a
  // rating can be marked Reliable or New. null (can't be read) hides that.
  const playerIds = [
    ...(session?.user?.id ? [session.user.id] : []),
    ...matches.flatMap(m => (m.open_match_players ?? []).map((p: any) => p.player_id as string)),
  ]
  const matchCounts = await loadMatchCounts(supabase, playerIds)
  // "Tell me when a game opens" (database 061), read by the server: users can't read that column themselves.
  const alertsRow = session ? await (createAdminClient() as any).from('profiles').select('open_play_alerts').eq('id', session.user.id).maybeSingle() : null
  const alerts = { on: !!alertsRow?.data?.open_play_alerts, ready: !alertsRow?.error }
  // A game found for them before matching was switched off, still waiting for their answer.
  const waiting = session ? await waitingGame(createAdminClient() as any, session.user.id).catch(() => null) : null

  return (
    <div>
      <PlayHero waiting={waiting} rating={viewerRating} />
      <FindGameList
        matches={matches}
        currentUserId={session?.user?.id ?? ''}
        viewerRating={viewerRating}
        homeVenueSlug={me?.home_venue_slug ?? null}
        matchCounts={matchCounts}
      />
      {session && <div className="mt-5"><OpenPlayAlerts initial={alerts.on} ready={alerts.ready} /></div>}
    </div>
  )
}
