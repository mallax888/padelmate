import { redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { COUNTRIES, VENUES } from '@/lib/venues'
import { isManagerRole, isOwnerRole } from '@/lib/view-mode'
import { covers, reachOf, scopeLabel, scopeOf, type TeamScope } from '@/lib/team'
import TeamView from '@/components/admin/TeamView'
import InviteTeam, { type PendingInvite } from '@/components/admin/InviteTeam'
import { pickAdminClub } from '@/lib/admin-club-server'
import { accessOf, managersClubs } from '@/lib/multi-club-server'
import { getVenue } from '@/lib/venues'

export const metadata = { title: 'Team' }

export const dynamic = 'force-dynamic'

export default async function TeamPage({ searchParams }: { searchParams?: { add?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller || !isManagerRole(caller.role)) redirect('/')
  // A manager of one club sees their club's team and can add, invite and remove other managers (never owners).
  const asManager = !isOwnerRole(caller.role)
  if (asManager && !caller.reach.venueSlug) redirect('/admin/today')

  // The service-role client only after the caller has been checked as an owner:
  // the team list needs everyone's role, which an ordinary session can't read
  // across clubs.
  const { data } = await createAdminClient()
    .from('profiles')
    .select('id, full_name, nickname, email, role, managed_venue_slug, managed_country')
    .in('role', ['staff', 'admin'])
    .order('full_name')

  // "Sees the money" (database 056): read on its own, so the page still works before that change is run.
  const { data: moneyRows } = await (createAdminClient() as any).from('profiles').select('id, sees_money').eq('role', 'staff').eq('sees_money', true)
  const seesMoney = new Set(((moneyRows ?? []) as any[]).map(r => r.id as string))
  // Several clubs (072): an investor's clubs, and which of them each team member runs.
  const myAccess = !asManager && caller.reach.venueSlug ? await accessOf(createAdminClient() as any, caller.id) : null
  const myClubs = myAccess ? Array.from(new Set([caller.reach.venueSlug!, ...myAccess])) : []
  // Someone who works at two clubs may be looking at the other one right now: their list says they are still on this team.
  const teamOf = asManager && caller.reach.venueSlug ? [caller.reach.venueSlug] : myClubs
  const theirClubs = teamOf.length ? await managersClubs(createAdminClient() as any, ((data ?? []) as any[]).map(p => p.id as string)) : {}
  const sharesAClub = (id: string) => (theirClubs[id] ?? []).some(s => teamOf.includes(s))
  const members = ((data ?? []) as any[])
    .map(p => ({ p, scope: scopeOf(p) as TeamScope }))
    // An owner for one club or country only sees the people inside their reach.
    .filter(({ p, scope }) => p.id === caller.id || covers(caller.reach, scope) || sharesAClub(p.id)
      // A manager also sees the club's own owners (locked), but not the people who run PadelTech.
      || (asManager && p.role === 'admin' && scope.kind !== 'all' && covers(reachOf(p), { kind: 'club', venueSlug: caller.reach.venueSlug! })))
    .map(({ p, scope }) => ({ p, scope: covers(caller.reach, scope) || !sharesAClub(p.id) ? scope : ({ kind: 'club', venueSlug: (theirClubs[p.id] ?? []).find(s => s === caller.reach.venueSlug) ?? (theirClubs[p.id] ?? []).find(s => teamOf.includes(s))! } as TeamScope) }))
    .map(({ p, scope }) => ({
      id: p.id as string,
      name: (p.nickname ?? p.full_name ?? 'Unnamed') as string,
      email: (p.email ?? '') as string,
      role: p.role as 'admin' | 'staff',
      scope,
      scopeLabel: scopeLabel(scope),
      isMe: p.id === caller.id,
      seesMoney: seesMoney.has(p.id),
      clubs: myClubs.length > 1 ? (theirClubs[p.id] ?? []).filter(s => myClubs.includes(s)) : undefined,
    }))
    .map(m => (m.clubs && m.clubs.length ? { ...m, scopeLabel: m.clubs.map(s => getVenue(s).name.replace(/^Pacific Padel /, '')).join(', ') } : m))

  const clubs = VENUES.filter(v => covers(caller.reach, { kind: 'club', venueSlug: v.slug }))
    .map(v => ({ slug: v.slug, name: v.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const countries = caller.reach.venueSlug ? [] : caller.reach.country ? [caller.reach.country] : COUNTRIES.map(c => c.name)
  // The club the invite box starts on: their own, else the one they last worked on (or a live one), never just the first
  // club in the alphabet.
  const defaultClub = clubs.length ? await pickAdminClub(clubs.map(c => c.slug), { managed: caller.reach.venueSlug, home: caller.homeVenueSlug }) : ''

  // Waiting invites inside this owner's reach. A missing table (database change 033 not run yet) just means "not switched on".
  const { data: inviteRows, error: inviteError } = await createAdminClient()
    .from('team_invites' as any)
    .select('id, email, role, managed_venue_slug, managed_country, expires_at, used_at, cancelled_at')
    .is('used_at', null).is('cancelled_at', null).gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
  const invites: PendingInvite[] = ((inviteRows ?? []) as any[])
    .filter(r => covers(caller.reach, scopeOf(r)) && (!asManager || r.role === 'staff'))
    .map(r => ({ id: r.id, email: r.email, role: r.role, scopeLabel: scopeLabel(scopeOf(r)), expiresAt: r.expires_at }))
  const canGrantAll = !asManager && !caller.reach.venueSlug && !caller.reach.country

  return (
    // On a computer the team list takes the width and the invite panel sits beside it; on a phone it's the team, then one
    // button to add someone.
    <div className="w-full">
      <h1 className="page-title">Team</h1>
      <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>{asManager ? 'Add the people who work the desk. The investor gets a note when the team changes.' : 'Who can run your clubs in the app'}</p>
      <div className="mt-6">
        <TeamView members={members} myClubs={myClubs.length > 1 ? myClubs.map(s => ({ slug: s, name: getVenue(s).name })) : []} clubs={clubs} countries={countries} canGrantAll={canGrantAll} defaultClub={defaultClub || (clubs[0]?.slug ?? '')} invites={invites} invitesOn={!inviteError} startAdd={searchParams?.add === '1'} asManager={asManager}
          aside={<InviteTeam clubs={clubs} canGrantAll={canGrantAll} defaultClub={defaultClub} ready={!inviteError} asManager={asManager} />} />
      </div>
    </div>
  )
}
