import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { saveMatch } from '@/lib/match-record'

export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { team1p1, team1p2, team2p1, team2p2, sets, matchWinner, notes, idempotencyKey } = await request.json()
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
  }

  const r = await saveMatch(admin, {
    team1: [team1p1, team1p2].filter(Boolean), team2: [team2p1, team2p2].filter(Boolean), sets, winnerTeam: matchWinner,
    recordedBy: session.user.id, notes, idempotencyKey,
  })
  if (!r.ok) return NextResponse.json({ error: 'Could not record match. Please try again.' }, { status: 500 })
  return NextResponse.json({ success: true })
}
