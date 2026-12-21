import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { getAppUrl } from '@/lib/env'
import { cancelTournament, joinTournament, leaveTournament, messageEntrants, removeEntry, takeOffer, updateSignup } from '@/lib/tournament-signup-server'

// Tournament sign-ups. Players: join (and pay), take a held spot, leave. Club team: settings, remove, message, cancel.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const tid = typeof b.tournamentId === 'string' ? b.tournamentId : ''
  const admin = createAdminClient() as any
  const appUrl = getAppUrl(request)
  let r: any
  switch (b.action) {
    case 'join': r = await joinTournament(admin, caller.id, tid, appUrl); break
    case 'take': r = await takeOffer(admin, caller.id, tid, appUrl); break
    case 'leave': r = await leaveTournament(admin, caller.id, tid); break
    case 'settings': r = await updateSignup(admin, caller, tid, b.settings); break
    case 'remove': r = await removeEntry(admin, caller, tid, b.entryId); break
    case 'message': r = await messageEntrants(admin, caller, tid, b.text); break
    case 'cancel': r = await cancelTournament(admin, caller, tid, b.reason); break
    default: return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json(r)
}
