import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'

export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  }

  const { endpoint, keys } = await request.json().catch(() => ({}))
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || !keys?.p256dh || !keys?.auth) {
    return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 })
  }

  // One row per phone or computer, and it belongs to whoever is logged in on it now. Written by the server: the row may still
  // be someone else's, which their own access can't change.
  const { error } = await createAdminClient()
    .from('push_subscriptions')
    .upsert({
      user_id: session.user.id,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    }, { onConflict: 'endpoint' })

  if (error) {
    return NextResponse.json({ error: 'Could not turn alerts on. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
