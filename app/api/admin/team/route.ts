import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { planTeamChange, scopeOf, type TeamAction } from '@/lib/team'
import { firstName, noteOwners } from '@/lib/owner-notes-server'
import { addAccess, clubsHereAndElsewhere, removeAllAccess } from '@/lib/multi-club-server'

// Add, change or remove a member of the team. The rules live in lib/team.ts
// (planTeamChange) so they can be tested on their own; this route only
// identifies the caller, loads the person being changed, and applies the plan.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const action = body?.action as TeamAction
  if (!['add', 'update', 'remove'].includes(action) || typeof body?.userId !== 'string') {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: row } = await admin
    .from('profiles')
    .select('id, role, managed_venue_slug, managed_country, full_name, nickname')
    .eq('id', body.userId)
    .maybeSingle()
  const target = row ? { id: (row as any).id as string, role: (row as any).role as string, scope: scopeOf(row as any) } : null
  // Someone who runs several clubs may be looking at another one right now. If one of this person's clubs is on their list,
  // they are on this team; what they do at clubs that belong to someone else is never touched.
  const split = row && action !== 'add' ? await clubsHereAndElsewhere(admin, caller, row as any) : null
  const at = caller.reach.venueSlug ?? split?.here[0]
  if (target && split?.here.length) target.scope = { kind: 'club', venueSlug: at! }
  // Changing the role of someone at another of the investor's own clubs: allowed, and they stay at that club.
  const stays = split && body.scope?.kind === 'club' && split.here.includes(body.scope.venueSlug) ? (body.scope.venueSlug as string) : null

  const { count: otherOwners } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'admin')
    .neq('id', body.userId)

  const plan = planTeamChange({
    action,
    caller: { id: caller.id, role: caller.role, reach: caller.reach },
    target,
    role: body.role,
    scope: stays ? { kind: 'club', venueSlug: at } : body.scope,
    otherOwners: otherOwners ?? 0,
  })
  // 'error' in plan, not !plan.ok: this repo isn't compiled with strictNullChecks,
  // so TypeScript can't narrow on a boolean flag.
  if ('error' in plan) return NextResponse.json({ error: plan.error }, { status: plan.status })
  if (action === 'update' && stays) plan.update.managed_venue_slug = stays

  if (split?.elsewhere.length) {
    // A role goes with the person, not the club: making them an investor here would make them one at the other club too.
    if (action === 'update' && plan.update.role !== target!.role) {
      return NextResponse.json({ error: 'They also work at another club, so their role can’t change here. Invite them with a different email instead.' }, { status: 409 })
    }
    const now = (row as any).managed_venue_slug as string
    if (action === 'remove') {
      const { error } = await (admin as any).from('club_access').delete().eq('user_id', body.userId).in('venue_slug', split.here)
      const moved = !error && split.here.includes(now) ? await admin.from('profiles').update({ managed_venue_slug: split.elsewhere[0], managed_country: null } as any).eq('id', body.userId) : null
      if (error || moved?.error) return NextResponse.json({ error: 'Could not save that change. Please try again.' }, { status: 500 })
    } else await addAccess(admin, body.userId, plan.update.managed_venue_slug)
    await noteChange()
    return NextResponse.json({ ok: true })
  }

  const { error } = await admin.from('profiles').update(plan.update).eq('id', body.userId)
  if (error) {
    console.error('Could not update team member', body.userId, error)
    return NextResponse.json({ error: 'Could not save that change. Please try again.' }, { status: 500 })
  }
  // Several clubs (072): the club list follows the change. Removing someone takes away every club; adding or moving
  // someone to a club adds it to their list.
  if (action === 'remove') await removeAllAccess(admin, body.userId)
  else await addAccess(admin, body.userId, plan.update.managed_venue_slug)
  // Every new manager sees the club's money from the start (database 085); an investor can turn it off for one person.
  if (plan.update.role === 'staff' && target?.role !== 'staff') await (admin as any).from('profiles').update({ sees_money: true }).eq('id', body.userId).then(() => {}, () => {})
  await noteChange()
  return NextResponse.json({ ok: true })

  // A manager changed the team: tell the club's owners, so nothing happens behind their back.
  async function noteChange() {
    if (caller!.role !== 'staff' || !caller!.reach.venueSlug) return
    const who = ((row as any)?.nickname ?? (row as any)?.full_name ?? 'someone') as string
    const what = action === 'add' ? `added ${who} as a manager` : action === 'remove' ? `removed ${who} from the team` : `changed ${who}'s clubs`
    await noteOwners(admin, caller!.reach.venueSlug, `${firstName(caller!.name)} ${what}.`, { type: 'team_change', byId: caller!.id })
  }
}
