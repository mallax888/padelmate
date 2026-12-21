import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { createServerClient } from '@/lib/supabase-server'
import { loadTeamCaller } from '@/lib/team-server'
import { loadLive, setLiveScore } from '@/lib/americano-live-server'
import { canManage } from '@/lib/tournament-server'

export const dynamic = 'force-dynamic'

// The live state of an Americano or Mexicano: leaderboard, courts and running scores. Public, like the share link.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? ''
  const { data: { session } } = await createServerClient().auth.getSession()
  const state = await loadLive(createAdminClient(), id, session?.user.id ?? null)
  if (!state) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 })
  const caller = session ? await loadTeamCaller() : null
  state.manage = !!caller && canManage(caller, { venue_slug: state.venueSlug })
  return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } })
}

// One point (or a spoken score) from the court's scoring phone.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b.matchId !== 'string' || ![b.a, b.b, b.version].every(n => Number.isInteger(n))) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const r = await setLiveScore(createAdminClient(), caller, { matchId: b.matchId, a: b.a, b: b.b, version: b.version })
  if ('error' in r) return NextResponse.json(r, { status: r.status })
  return NextResponse.json(r)
}
