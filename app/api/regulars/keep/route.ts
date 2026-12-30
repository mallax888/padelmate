import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { keepGoing, keepOffer } from '@/lib/regulars'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const me = async () => (await createServerClient().auth.getSession()).data.session?.user.id ?? null

// "Keep it going": the four games that would be added to one of your own weekly runs, with their prices.
export async function GET(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const id = new URL(request.url).searchParams.get('id') ?? ''
  if (!UUID.test(id)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const r = await keepOffer(createAdminClient(), { userId, regularId: id })
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ weeks: r.weeks, friends: r.friends }, { headers: { 'Cache-Control': 'no-store' } })
}

// Add them. Nothing is charged: each is held until 2 days before it's played.
export async function POST(request: Request) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const body = await request.json().catch(() => ({}))
  if (typeof body?.id !== 'string' || !UUID.test(body.id)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const r = await keepGoing(createAdminClient(), { userId, regularId: body.id })
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ ok: true, booked: r.booked, clashes: r.clashes })
}
