import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { getAppUrl } from '@/lib/env'
import { enterLeague, withdraw, startLeague, setResult, sendSub } from '@/lib/leagues-server'

// One league: enter with a partner (and pay), leave before it starts, start it (club team), set a result (club
// team), or send a sub for one of your matches.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const admin = createAdminClient() as any
  const r = b?.action === 'enter' ? await enterLeague(admin, caller.id, params.id, b.partnerId, getAppUrl(request))
    : b?.action === 'withdraw' ? await withdraw(admin, caller.id, params.id)
    : b?.action === 'start' ? await startLeague(admin, caller, params.id)
    : b?.action === 'result' ? await setResult(admin, caller, b.matchId, b.winner)
    : b?.action === 'sub' ? await sendSub(admin, caller.id, b.matchId, b.subId)
    : { ok: false as const, status: 400, error: 'Invalid request.' }
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
