import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { saveMatch } from '@/lib/match-record'
import { createHandClaim } from '@/lib/results-server'

// A score typed in by hand. From someone who played, it waits for another player's Yes (lib/results-server.ts); from the
// club's own team, for a game they weren't in, it counts straight away.

export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { team1p1, team1p2, team2p1, team2p2, sets, matchWinner, notes, idempotencyKey, bookingId } = await request.json()
  if (!team1p1 || !team2p1 || !matchWinner) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }
  const admin = createAdminClient() as any

  const players = [team1p1, team1p2, team2p1, team2p2].filter(Boolean)
  if (!players.includes(session.user.id)) {
    const { data: recorder } = await admin.from('profiles').select('role').eq('id', session.user.id).single()
    if (!recorder || !['staff', 'admin'].includes(recorder.role)) {
      return NextResponse.json({ error: 'You can only record matches you played in' }, { status: 403 })
    }
  } else {
    const c = await createHandClaim(admin, session.user.id, { team1: [team1p1, team1p2].filter(Boolean), team2: [team2p1, team2p2].filter(Boolean), sets, winnerTeam: matchWinner, notes, idempotencyKey, bookingId })
    if (c.ok !== false) return NextResponse.json({ success: true, waiting: true })
    if (!c.needsUpdate) return NextResponse.json({ error: c.error }, { status: c.status })
    // Until the 087 database change is run, it counts straight away, as it always has.
  }

  const r = await saveMatch(admin, {
    team1: [team1p1, team1p2].filter(Boolean), team2: [team2p1, team2p2].filter(Boolean), sets, winnerTeam: matchWinner,
    recordedBy: session.user.id, notes, idempotencyKey, bookingId: typeof bookingId === 'string' ? bookingId : null,
  })
  if (!r.ok) return NextResponse.json({ error: 'Could not record match. Please try again.' }, { status: 500 })
  return NextResponse.json({ success: true })
}
