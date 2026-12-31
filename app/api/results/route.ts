import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { createClaim, decideClaim, skipGame } from '@/lib/results-server'

async function me(): Promise<string | null> {
  const { data: { session } } = await createServerClient().auth.getSession()
  return session?.user.id ?? null
}

// "Who won?": send a result for a game you played (it waits for another player's Yes), or Skip it.
export async function POST(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const admin = createAdminClient() as any
  if (b?.skip === true) {
    if (typeof b.bookingId !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    const skipped = await skipGame(admin, userId, b.bookingId)
    if (skipped === null) return NextResponse.json({ error: 'That game can’t be found.' }, { status: 404 })
    return skipped ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  }
  const r = await createClaim(admin, userId, b)
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json({ ok: true })
}

// Yes or No on a result another player sent.
export async function PATCH(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.id !== 'string' || typeof b?.yes !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const r = await decideClaim(createAdminClient() as any, userId, b.id, b.yes)
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json({ ok: true })
}
