import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'

// The iPhone app hands over this phone's alert code from Apple (lib/native-app.ts). One row per phone; a phone that
// changes hands moves to the person now signed in on it.
export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const token = typeof b?.token === 'string' ? b.token.trim() : ''
  const platform = b?.platform === 'android' ? 'android' : 'ios'
  if (!/^[A-Za-z0-9:_\-]{20,300}$/.test(token)) return NextResponse.json({ error: 'Invalid token' }, { status: 400 })
  const { error } = await (createAdminClient() as any).from('native_push_tokens')
    .upsert({ user_id: session.user.id, token, platform, updated_at: new Date().toISOString() }, { onConflict: 'token' })
  if (error) return NextResponse.json({ error: 'Phone alerts aren’t switched on yet.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}

// Alerts turned off on this phone, or its owner logged out.
export async function DELETE(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.token !== 'string') return NextResponse.json({ error: 'Invalid token' }, { status: 400 })
  await (createAdminClient() as any).from('native_push_tokens').delete().eq('token', b.token).eq('user_id', session.user.id)
  return NextResponse.json({ ok: true })
}
