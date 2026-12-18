import { splitOn } from '@/lib/club-access'
import { isDeleted } from '@/lib/deleted'
import { pickAdminClub } from '@/lib/admin-club-server'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { isManagerRole, seesMoney } from '@/lib/view-mode'
import { currentMode } from '@/lib/view-mode-server'
﻿import { createServerClient } from '@/lib/supabase-server'
import PlayersDirectory from '@/components/players/PlayersDirectory'
import { createAdminClient } from '@/lib/supabase-admin'
import { VENUES, getVenue } from '@/lib/venues'
import { currencyForRegion } from '@/lib/currency'
import { loadClubPlayers } from '@/lib/club-players-server'
import ClubPicker from '@/components/ui/ClubPicker'
import ClubPlayers from '@/components/players/ClubPlayers'
import { effectivePlans, type Plan } from '@/lib/plan-rules'
import { loadPlanRows } from '@/lib/club-plans'
import { contactsAvailable, loadContacts } from '@/lib/contacts-server'
import { contactSummary, type Contact, type ContactSummary } from '@/lib/contact-rules'
import { gamesPlayed } from '@/lib/games-played-server'

export const metadata = { title: 'Players' }

export default async function PlayersPage({ searchParams }: { searchParams?: { venue?: string; seg?: string; plan?: string } }) {
  const supabase = createServerClient()
  // A club's own people see only that club's players. Club accounts are never on a leaderboard.
  const caller = await loadTeamCaller()
  // The club's own list (filters, messaging, money) only in Manager or Owner view; in Player view a club account
  // sees the same plain list as every player.
  const managing = !!caller && isManagerRole(caller.role) && currentMode(caller.role) !== 'player'

  let players: any[] = []
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, nickname, member_number, skill_level, skill_rating, membership_tier, ranking_points, wins, losses, role, home_venue_slug, avatar_url')
      .order('member_number', { ascending: true })

    if (!error && data) {
      players = (data as any[]).filter((p: any) => {
        if (isDeleted(p)) return false // deleted accounts are off every list
        if (managing) return p.role === 'member' && (p.home_venue_slug ? covers(caller!.reach, { kind: 'club', venueSlug: p.home_venue_slug }) : caller!.reach.venueSlug === null && caller!.reach.country === null)
        return splitOn() ? p.role === 'member' : p.role !== 'staff'
      })
    }
  } catch (e) {
    console.error('Players page error:', e)
  }

  // A club's owner or front desk gets a working list of the club's players, with what they have really done there.
  let club: { slug: string; name: string; currency: any; today: string; list: any[]; choices: { slug: string; name: string }[]; contacts: Contact[]; contactInfo: ContactSummary | null; plans: Plan[] | null } | null = null
  if (managing && caller) {
    try {
      const admin = createAdminClient() as any
      const { data: cts } = await admin.from('courts').select('venue_slug').eq('is_active', true)
      const withCourts = new Set(((cts ?? []) as any[]).map(c => c.venue_slug as string))
      const choices = VENUES.filter(v => withCourts.has(v.slug) && covers(caller.reach, { kind: 'club', venueSlug: v.slug })).map(v => ({ slug: v.slug, name: v.name }))
      // Same rule as Today: the club asked for, else the person's own club, else the first.
      const slug = choices.length ? await pickAdminClub(choices.map(c => c.slug), { wanted: searchParams?.venue, managed: caller.reach.venueSlug, home: caller.homeVenueSlug }) : undefined
      if (slug) {
        const v = getVenue(slug)
        const loaded = await loadClubPlayers(admin, slug)
        // People the owner imported who have not joined yet (owner only). Quietly absent until the database change is run.
        let contacts: Contact[] = [], contactInfo: ContactSummary | null = null
        if (caller.role === 'admin' && (await contactsAvailable(admin))) { contacts = await loadContacts(admin, slug); contactInfo = contactSummary(contacts, Date.now()) }
        // The club's plans, so the owner can change a player's plan from their card. Owners only; front desk never sees money.
        const planRows = caller.role === 'admin' ? await loadPlanRows(admin, [slug]) : null
        const plans = planRows ? effectivePlans(planRows, slug) : null // null before the club plans database change: no Change plan
        club = { slug, name: v.name, currency: currencyForRegion(v.region), today: loaded.today, list: loaded.players, choices, contacts, contactInfo, plans }
      }
    } catch (e) { console.error('Club players error:', e) }
  }

  // Games played (any club) for the players' list: levels and the "Games played" ranking.
  if (!club && players.length) {
    try {
      const counts = await gamesPlayed(createAdminClient() as any, players.map(p => p.id))
      players = players.map(p => ({ ...p, games: counts.get(p.id) ?? 0 }))
    } catch (e) { console.error('Games played error:', e) }
  }
  const { data: { session } } = await supabase.auth.getSession()

  return (
    <div>
      <div className="mb-5" style={{ userSelect: 'none' }}>
        <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>Players</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>{club ? `${club.list.length} ${club.list.length === 1 ? 'player' : 'players'} at ${club.name}` : managing ? 'Your club\u2019s players, with their stats and ranking' : 'Everyone on PadelTech, with their stats and ranking'}</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">

        {/* Player cards */}
        {club ? (
          <div className="w-full lg:flex-1 min-w-0">
            {club.choices.length > 1 && <ClubPicker choices={club.choices} current={club.slug} hrefPrefix="/players?venue=" />}
            <ClubPlayers players={club.list} today={club.today} venueSlug={club.slug} club={club.name} currency={club.currency} showMoney={seesMoney(caller!.role, currentMode(caller!.role))} canMessage={caller!.role === 'admin'} contacts={club.contacts} contactInfo={club.contactInfo} canImport={caller!.role === 'admin'} emailReady={!!process.env.RESEND_API_KEY} plans={club.plans} initialSegment={searchParams?.seg} initialPlan={/^[a-z0-9_-]{1,40}$/i.test(searchParams?.plan ?? '') ? searchParams!.plan : undefined} />
          </div>
        ) : <PlayersDirectory players={players} meId={session?.user.id ?? null} />}

      </div>
    </div>
  )
}

