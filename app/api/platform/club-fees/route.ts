import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { canChangeFees, planFeeChange } from '@/lib/fee-changes'
import { cancelFeeChange, scheduleFeeChange } from '@/lib/fee-changes-server'
import { loadClubAccount, feeOf } from '@/lib/club-payments'
import { venueClock } from '@/lib/today'
import { getAppUrl } from '@/lib/env'

// PadelTech's fee for one club. Only the people named in PLATFORM_ADMIN_EMAILS can change it, and never on the spot:
// a change is scheduled (a rise at least 30 days out), the club's owners are told straight away, and it starts by
// itself on its day. A waiting change can be cancelled. Owners never see an editable fee.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (!isPlatformAdmin(caller) || !canChangeFees(caller.email)) {
    return NextResponse.json({ error: 'Only the people named in PLATFORM_ADMIN_EMAILS (a setting in Vercel) can change fees.' }, { status: 403 })
  }
  const b = await request.json().catch(() => ({}))
  const admin = createAdminClient() as any

  if (b?.action === 'cancel') {
    if (typeof b.id !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    const r = await cancelFeeChange(admin, b.id)
    return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json({ ok: true })
  }

  if (typeof b?.venueSlug !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const account = await loadClubAccount(admin, b.venueSlug)
  if (!account) return NextResponse.json({ error: 'That club has not started connecting Stripe yet.' }, { status: 404 })
  const current = feeOf(account)
  const plan = planFeeChange({ current, percent: b.percent, fixed: b.fixed ?? 0, startsOn: b.startsOn, today: venueClock(b.venueSlug, Date.now()).date })
  if ('error' in plan) return NextResponse.json({ error: plan.error }, { status: 400 })
  const note = typeof b.note === 'string' && b.note.trim() ? b.note.trim().slice(0, 300) : null
  const r = await scheduleFeeChange(admin, { venueSlug: b.venueSlug, from: current, to: plan.fee, startsOn: plan.startsOn, now: plan.now, by: caller.id, note, origin: getAppUrl(request) })
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ ok: true, change: r.change, told: r.told, startedNow: plan.now })
}
