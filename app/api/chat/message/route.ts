import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { voteRematch, reportMessage, editMessage, deleteMessage, undoDelete } from '@/lib/chat-server'

// One message in a game chat: answer "Same time next week?" (yes or no), report it, or edit / delete / undo-delete your own.
export async function POST(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.id !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const admin = createAdminClient() as any
  const r = b.action === 'report' ? await reportMessage(admin, session.user.id, b.id)
    : b.action === 'edit' ? await editMessage(admin, session.user.id, b.id, b.text)
    : b.action === 'delete' ? await deleteMessage(admin, session.user.id, b.id)
    : b.action === 'undo-delete' ? await undoDelete(admin, session.user.id, b.id)
    : typeof b.yes === 'boolean' ? await voteRematch(admin, session.user.id, b.id, b.yes)
    : { ok: false as const, status: 400, error: 'Invalid request.' }
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
