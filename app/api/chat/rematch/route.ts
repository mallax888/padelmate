import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { markRematchBooked } from '@/lib/chat-server'

// Called by the booking screen when a "Same time next week?" game has been booked from the chat.
export async function POST(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  if (typeof b?.messageId !== 'string' || typeof b?.bookingId !== 'string') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const r = await markRematchBooked(createAdminClient() as any, session.user.id, b.messageId, b.bookingId)
  return r.ok === false ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json({ ok: true })
}
