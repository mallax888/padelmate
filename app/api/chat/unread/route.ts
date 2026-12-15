import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { unreadCounts } from '@/lib/chat-server'

export const dynamic = 'force-dynamic'

// New-message counts for the Chat buttons: /api/chat/unread?ids=<booking>,<booking>
export async function GET(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ counts: {} })
  const ids = (new URL(request.url).searchParams.get('ids') ?? '').split(',').filter(Boolean)
  return NextResponse.json({ counts: await unreadCounts(createAdminClient() as any, session.user.id, ids) })
}
