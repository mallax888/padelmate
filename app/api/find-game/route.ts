import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { viewMatch, sayOut, settleGame } from '@/lib/find-game-server'

// A game found for four players: GET ?match=<id>, and POST { action: 'out', matchId } for "I can't make this one".
async function me() {
  const { data: { session } } = await createServerClient().auth.getSession()
  return session?.user.id ?? null
}

export async function GET(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const admin = createAdminClient() as any
  const v = await viewMatch(admin, userId, new URL(request.url).searchParams.get('match') ?? '')
  if ('error' in v) return NextResponse.json({ error: v.error }, { status: v.status })
  // A payment may have landed since: settle first so the page shows "Game on" straight away.
  if (v.status === 'offered' && v.bookingId && await settleGame(admin, v.bookingId)) return NextResponse.json(await viewMatch(admin, userId, v.id))
  return NextResponse.json(v)
}

export async function POST(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const body = await request.json().catch(() => ({}))
  // A page left open from before: the times are gone, the open games are on Play.
  if (body?.action === 'save') return NextResponse.json({ error: 'We don\u2019t match players any more. Join an open game on Play, or start your own.' }, { status: 410 })
  if (body?.action !== 'out' || typeof body?.matchId !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const r = await sayOut(createAdminClient() as any, userId, body.matchId)
  return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json({ ok: true })
}
