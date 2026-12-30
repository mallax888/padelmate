import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { ladderAction } from '@/lib/ladder-server'

// A ladder: join, challenge, accept or decline, take back or call off, and enter who won. The other player is told.
export async function POST(request: Request) {
  const me = createServerClient()
  const { data: { session } } = await me.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Log in first.' }, { status: 401 })
  const r = await ladderAction(me, createAdminClient(), session.user.id, await request.json().catch(() => ({})))
  return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
