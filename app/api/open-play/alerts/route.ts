import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'

// Switch "Tell me when a game opens" on or off for yourself (database 061).
export async function POST(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.on !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const { error } = await (createAdminClient() as any).from('profiles').update({ open_play_alerts: b.on }).eq('id', session.user.id)
  if (error) {
    if (/open_play_alerts/.test(error.message ?? '')) return NextResponse.json({ error: 'Run database update 061 first.' }, { status: 503 })
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
