import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { saveRequest, stopLooking, viewMine, viewMatch, sayOut, settleGame } from '@/lib/find-game-server'

// Find me a game. GET: where I am (none / looking / a game waiting), or one found game (?match=<id>).
// POST { action: 'save', slots, venues, kind } | { action: 'stop' } | { action: 'out', matchId }.
async function me() {
  const { data: { session } } = await createServerClient().auth.getSession()
  return session?.user.id ?? null
}

export async function GET(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const admin = createAdminClient() as any
  const matchId = new URL(request.url).searchParams.get('match')
  if (matchId) {
    const v = await viewMatch(admin, userId, matchId)
    if ('error' in v) return NextResponse.json({ error: v.error }, { status: v.status })
    // A payment may have landed since: settle first so the page shows "Game on" straight away.
    if (v.status === 'offered' && v.bookingId && await settleGame(admin, v.bookingId)) {
      const again = await viewMatch(admin, userId, matchId)
      return NextResponse.json(again)
    }
    return NextResponse.json(v)
  }
  return NextResponse.json(await viewMine(admin, userId))
}

export async function POST(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const body = await request.json().catch(() => ({}))
  const admin = createAdminClient() as any
  const r = body?.action === 'save' ? await saveRequest(admin, userId, body)
    : body?.action === 'stop' ? await stopLooking(admin, userId)
    : body?.action === 'out' && typeof body?.matchId === 'string' ? await sayOut(admin, userId, body.matchId)
    : { error: 'Invalid request.', status: 400 }
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ ok: true, mine: await viewMine(admin, userId) })
}
