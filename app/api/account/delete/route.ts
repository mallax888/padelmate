import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { canDelete, deleteAccount } from '@/lib/account-delete-server'

// Can this account be deleted right now? (Upcoming games or a club team account say why not.)
export async function GET() {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  return NextResponse.json(await canDelete(createAdminClient() as any, session.user.id))
}

// Delete my account: they type DELETE to confirm. Signs them out afterwards.
export async function POST(request: Request) {
  const supabase = createServerClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (String(b?.confirm ?? '').trim().toUpperCase() !== 'DELETE') return NextResponse.json({ error: 'Type DELETE to confirm.' }, { status: 400 })
  const r = await deleteAccount(createAdminClient() as any, session.user.id)
  if (r.ok === false) return NextResponse.json({ error: r.error }, { status: r.status })
  await supabase.auth.signOut().catch(() => null)
  return NextResponse.json({ ok: true })
}
