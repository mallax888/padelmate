import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { planTeamChange, scopeOf, type TeamAction } from '@/lib/team'
import { firstName, noteOwners } from '@/lib/owner-notes-server'
import { addAccess, removeAllAccess } from '@/lib/multi-club-server'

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
    scope: body.scope,
    otherOwners: otherOwners ?? 0,
  })
  // 'error' in plan, not !plan.ok: this repo isn't compiled with strictNullChecks,
  // so TypeScript can't narrow on a boolean flag.
  if ('error' in plan) return NextResponse.json({ error: plan.error }, { status: plan.status })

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
  // A manager changed the team: tell the club's owners, so nothing happens behind their back.
  if (caller.role === 'staff' && caller.reach.venueSlug) {
    const who = ((row as any)?.nickname ?? (row as any)?.full_name ?? 'someone') as string
    const what = action === 'add' ? `added ${who} as a manager` : action === 'remove' ? `removed ${who} from the team` : `changed ${who}'s clubs`
    await noteOwners(admin, caller.reach.venueSlug, `${firstName(caller.name)} ${what}.`, { type: 'team_change', byId: caller.id })
  }
  return NextResponse.json({ ok: true })
}
