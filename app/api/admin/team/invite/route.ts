import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { inviteExpiry, newInviteToken, planInvite } from '@/lib/club-access'
import { MIGRATION_MESSAGE, emailHasAccount, escapeHtml, joinLink, sendClubEmail, tableMissing } from '@/lib/club-server'
import { covers, scopeLabel, scopeOf } from '@/lib/team'
import { roleLabel } from '@/lib/view-mode'
import { firstName, noteOwners } from '@/lib/owner-notes-server'

// An owner invites a new team member by email (a manager may invite another manager; the owner gets a note). The invite is the only way to get a club
// account: the person sets a password from the emailed link and lands on the club dashboard.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const admin = createAdminClient() as any

  const email = String(b?.email ?? '').trim().toLowerCase()
  const plan = planInvite({ caller: { role: caller.role, reach: caller.reach }, email, role: b?.role, scope: b?.scope, emailHasAccount: email ? await emailHasAccount(admin, email) : false })
  if ('error' in plan) return NextResponse.json({ error: plan.error }, { status: plan.status })

  const { token, hash } = newInviteToken()
  const { error } = await admin.from('team_invites').insert({
    created_at: new Date().toISOString(), token_hash: hash, email: plan.email, role: plan.role, ...plan.columns, invited_by: caller.id, expires_at: inviteExpiry(Date.now()),
  })
  if (error) {
    if (tableMissing(error)) return NextResponse.json({ error: MIGRATION_MESSAGE.replace("Starting a club", 'Inviting by email') }, { status: 503 })
    console.error('Could not create a team invite', error)
    return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 })
  }

  // Invited before and still waiting? The new invite takes its place, so the team list shows them once and only one link works.
  const { data: older } = await admin.from('team_invites').select('id, managed_venue_slug, managed_country').eq('email', plan.email).neq('token_hash', hash).is('used_at', null).is('cancelled_at', null)
  const replaced = ((older ?? []) as any[]).filter(r => covers(caller.reach, scopeOf(r))).map(r => r.id)
  if (replaced.length) await admin.from('team_invites').update({ cancelled_at: new Date().toISOString() }).in('id', replaced)

  const link = joinLink(request, token)
  const where = scopeLabel(scopeOf(plan.columns))
  const emailed = await sendClubEmail({
    to: plan.email, subject: `${caller.name ?? 'An investor'} invited you to ${plan.role === 'admin' ? 'invest in' : 'manage'} a club`, heading: `Welcome to the team`,
    intro: `${escapeHtml(caller.name ?? 'An investor')} invited you to join <b>${escapeHtml(where)}</b> on PadelTech.`,
    rows: [{ label: 'Your role', value: roleLabel(plan.role) ?? 'Manager' }, { label: 'Your club', value: where }],
    tip: plan.role === 'admin'
      ? '<b>Your first jobs:</b> connect your bank so players can pay by card, and invite your manager. They do the rest.'
      : '<b>Your first jobs:</b> add the courts and their prices, set the opening hours, then invite your players. Your starter pack has a poster and a ready-made message.',
    ctaText: 'Set my password', ctaUrl: link, note: 'This link works once and expires in 7 days.',
    footer: 'If you do not know the person who invited you, ignore this email and nothing happens.',
    preheader: `Join ${where} on PadelTech`,
  })
  if (caller.role === 'staff' && caller.reach.venueSlug) await noteOwners(admin, caller.reach.venueSlug, `${firstName(caller.name)} invited ${plan.email} to join as a manager.`, { type: 'team_change', byId: caller.id })
  return NextResponse.json({ ok: true, emailed, link })
}
