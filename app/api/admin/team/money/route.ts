import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers, scopeOf } from '@/lib/team'
import { clubsHereAndElsewhere } from '@/lib/multi-club-server'

// "Sees the money" for one manager: owners only, for managers inside their own reach.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin') return NextResponse.json({ error: 'Only an investor can change that.' }, { status: 403 })
  const body = await request.json().catch(() => ({}))
  if (typeof body?.userId !== 'string' || typeof body?.on !== 'boolean') return NextResponse.json({ error: 'Invalid request' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: row } = await admin.from('profiles').select('id, role, managed_venue_slug, managed_country').eq('id', body.userId).maybeSingle()
  if (!row || row.role !== 'staff') return NextResponse.json({ error: 'That person is not a manager.' }, { status: 400 })
  const scope = scopeOf(row)
  // They may be looking at another of their clubs right now: working at one of this investor's is enough.
  if (!covers(caller.reach, scope) && !(await clubsHereAndElsewhere(admin, caller, row))?.here.length) return NextResponse.json({ error: 'That person covers clubs outside your reach.' }, { status: 403 })

  const { error } = await admin.from('profiles').update({ sees_money: body.on }).eq('id', body.userId)
  if (error) {
    if (/sees_money/.test(error.message ?? '')) return NextResponse.json({ error: 'Run database update 056 first.' }, { status: 409 })
    console.error('Could not change sees_money', body.userId, error)
    return NextResponse.json({ error: 'Could not save that. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true, on: body.on })
}
