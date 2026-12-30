import { courtNamesFor } from '@/lib/tournament-courts'
import { notFound } from 'next/navigation'
import { createServerClient } from '@/lib/supabase-server'
import { loadTeamCaller } from '@/lib/team-server'
import { canManage as canManageTournament } from '@/lib/tournament-server'
import TournamentHub from '@/components/tournaments/TournamentHub'
import { createAdminClient } from '@/lib/supabase-admin'
import { signupView } from '@/lib/tournament-signup-server'
import { getVenue } from '@/lib/venues'
import { venueClock } from '@/lib/today'
import { timezoneForVenueSlug } from '@/lib/timezone'
import { formatName } from '@/lib/tournament-formats'
import { DEFAULT_SIGNUP } from '@/lib/tournament-signup'
import { allRows } from '@/lib/paged'

export const metadata = { title: 'Tournament' }

export default async function TournamentPage({ params }: { params: { id: string } }) {
  const supabase = createServerClient()
  const caller = await loadTeamCaller()

  const { data: tournament } = await supabase.from('tournaments').select('*').eq('id', params.id).single()
  if (!tournament) notFound()

  const { data: tournamentPlayers } = await supabase
    .from('tournament_players')
    .select('*, profiles(full_name, nickname)')
    .eq('tournament_id', params.id)

  const { data: matches } = await supabase
    .from('tournament_matches')
    .select('*')
    .eq('tournament_id', params.id)
    .order('round_number', { ascending: true })

  // Staff can change a tournament only at the clubs they look after.
  const canManage = !!caller && canManageTournament(caller, tournament)
  const { data: allPlayers } = canManage
    ? await allRows(supabase.from('profiles').select('id, full_name, nickname').not('role', 'eq', 'staff').order('full_name', { ascending: true }))
    : { data: [] as { id: string; full_name: string | null; nickname: string | null }[] }

  // Sign-ups (database 075): players join and pay here; the club team sees the entries.
  const view = await signupView(createAdminClient() as any, params.id, caller?.id ?? null, canManage, Date.now(), caller?.role === 'admin' || !!caller?.seesMoney)
  const venue = getVenue((tournament as any).venue_slug)
  const t: any = tournament
  const names = await courtNamesFor(createAdminClient(), t.venue_slug)
  const courtNames = (t.court_ids ?? []).map((cid: string) => names[cid]).filter(Boolean)
  // The close time as the club's own clock shows it (the form's date-and-time box has no time zone).
  const localClose = t.signup_closes_at ? (() => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezoneForVenueSlug(t.venue_slug), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t.signup_closes_at)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` })() : ''
  const initial = { ...DEFAULT_SIGNUP, signupOpen: !!t.signup_open, entryDollars: t.entry_cents != null ? String((t.entry_cents ?? 0) / 100) : DEFAULT_SIGNUP.entryDollars,
    maxPlayers: t.max_players ? String(t.max_players) : '', startTime: t.start_time ? String(t.start_time).slice(0, 5) : DEFAULT_SIGNUP.startTime, closesAt: localClose,
    refundHours: t.refund_hours ?? 24, membersOnly: !!t.members_only, waitlist: t.waitlist !== false, prizes: t.prizes ?? '' }
  const showPanel = view?.on && (canManage ? t.status !== 'completed' : (t.signup_open || !!view.mine || t.status === 'cancelled'))
  // "Courts 1, 2 and 4": each one named, so a gap isn't read as a run.
  const nos = courtNames.map((n: string) => n.replace(/^Court /, ''))
  const courtsLine = courtNames.length < 2 ? courtNames[0] ?? '' : `${courtNames.every((n: string) => /^Court /.test(n)) ? 'Courts ' : ''}${nos.slice(0, -1).join(', ')} and ${nos[nos.length - 1]}`
  if (view?.price) view.price = view.price.replace(/\.00$/, '')
  return (
    <TournamentHub
      tournament={tournament as any}
      courts={names}
      tournamentPlayers={(tournamentPlayers ?? []) as any}
      matches={(matches ?? []) as any}
      allPlayers={allPlayers ?? []}
      canManage={canManage}
      currentUserId={caller?.id ?? ''}
      today={venueClock((tournament as any).venue_slug, Date.now()).date}
      signup={view ? {
        view, show: !!showPanel, initial,
        facts: { id: t.id, name: t.name, date: t.date, start_time: t.start_time ? String(t.start_time).slice(0, 5) : null, end_time: t.end_time ? String(t.end_time).slice(0, 5) : null, format: t.format, formatName: formatName(t.format), points: t.points_to_win, rounds: t.total_rounds, club: venue?.name ?? '', address: venue ? `${venue.name}, ${venue.address}` : '', courts: courtsLine },
      } : null}
    />
  )
}
