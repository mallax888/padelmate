import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { setManagerClubs } from '@/lib/multi-club-server'

// Which of the investor's clubs a manager runs (072): one switch per club on the Team page.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const r = await setManagerClubs(createAdminClient() as any, { id: caller.id, role: caller.role, managedVenue: caller.reach.venueSlug }, b?.userId, b?.clubs)
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
