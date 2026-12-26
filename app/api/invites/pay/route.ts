import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { getAppUrl } from '@/lib/env'
import { startFirstCome } from '@/lib/first-come-server'

// First come, first serve: "Pay & join" from a join link. Holds a spot for 10 minutes and opens Stripe's page.
export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Please log in to join.' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const r = await startFirstCome(createAdminClient(), { userId: session.user.id, token: b?.token, origin: getAppUrl(request), nowMs: Date.now() })
  if ('url' in r) return NextResponse.json({ url: r.url })
  if ('joined' in r) return NextResponse.json({ joined: true })
  if ('full' in r) return NextResponse.json({ full: true, error: 'All the spots have gone.' }, { status: 409 })
  if ('busy' in r) return NextResponse.json({ busy: true, error: `The last spots are being paid for right now. Try again in ${r.minutes} minutes.` }, { status: 409 })
  return NextResponse.json({ error: r.error }, { status: r.status })
}
