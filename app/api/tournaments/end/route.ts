import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { endTournament } from '@/lib/tournament-server'

// End a live tournament now, with the matches already scored (club team only).
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b.tournamentId !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const result = await endTournament(createAdminClient(), caller, b.tournamentId)
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json(result)
}
