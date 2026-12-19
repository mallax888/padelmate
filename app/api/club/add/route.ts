import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { requestClub } from '@/lib/multi-club-server'

// "Add another club" (072): an investor asks for another club on their account; PadelTech approves it.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const r = await requestClub(createAdminClient() as any, { id: caller.id, role: caller.role, email: caller.email, name: caller.name, managedVenue: caller.reach.venueSlug }, b)
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
