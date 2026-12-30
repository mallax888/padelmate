import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { getAppUrl } from '@/lib/env'
import { syncClubs } from '@/lib/clubs-sync'
import { startHire } from '@/lib/hire-server'

// A player adds rackets and/or balls to a game they're in, and pays on Stripe's page.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.bookingId !== 'string' || !/^[0-9a-f-]{36}$/.test(b.bookingId)) return NextResponse.json({ error: 'Which game is this for?' }, { status: 400 })
  const r = await startHire(createAdminClient(), { bookingId: b.bookingId, userId: session.user.id, rackets: b.rackets, balls: b.balls, origin: getAppUrl(request), nowMs: Date.now() })
  return 'url' in r ? NextResponse.json({ url: r.url }) : NextResponse.json({ error: r.error }, { status: r.status })
}
