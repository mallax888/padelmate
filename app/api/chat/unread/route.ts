import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { unreadCounts, unreadTotal } from '@/lib/chat-server'

export const dynamic = 'force-dynamic'

// New-message counts for the Chat buttons: /api/chat/unread?ids=<booking>,<booking>. Without ids: the total over all
// your games, for the Chats button.
export async function GET(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  const asked = new URL(request.url).searchParams.get('ids')
  if (!session) return NextResponse.json(asked === null ? { total: 0 } : { counts: {} })
  if (asked === null) return NextResponse.json({ total: await unreadTotal(createAdminClient() as any, session.user.id) })
  const ids = asked.split(',').filter(Boolean)
  return NextResponse.json({ counts: await unreadCounts(createAdminClient() as any, session.user.id, ids) })
}
