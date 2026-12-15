import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { createLeague } from '@/lib/leagues-server'

// The club team sets up a new league.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const r = await createLeague(createAdminClient() as any, caller, await request.json().catch(() => ({})))
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
