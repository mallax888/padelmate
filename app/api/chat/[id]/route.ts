import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { viewChat, postMessage, putOnOpenPlay, askRematch, setMuted } from '@/lib/chat-server'

export const dynamic = 'force-dynamic'

async function me(): Promise<string | null> {
  const { data: { session } } = await createServerClient().auth.getSession()
  return session?.user.id ?? null
}
const send = (r: any) => (r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r))

// A game's chat: read it (which marks it read), or send a message.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  return send(await viewChat(createAdminClient() as any, userId, params.id))
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  return send(await postMessage(createAdminClient() as any, userId, params.id, b?.text))
}

// The chat's buttons: mute or unmute, "Need a 4th?" (Open play), "Same time next week?".
export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const userId = await me()
  if (!userId) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const admin = createAdminClient() as any
  if (b?.action === 'mute' || b?.action === 'unmute') return send(await setMuted(admin, userId, params.id, b.action === 'mute'))
  if (b?.action === 'fourth') return send(await putOnOpenPlay(admin, userId, params.id))
  if (b?.action === 'rematch') return send(await askRematch(admin, userId, params.id))
  return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
}
