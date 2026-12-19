import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { switchClub } from '@/lib/multi-club-server'

// The club switcher row (072): look at another of your clubs. Only a club on your own list.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const r = await switchClub(createAdminClient() as any, { id: caller.id, role: caller.role }, b?.venueSlug)
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
