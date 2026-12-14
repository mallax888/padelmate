import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'

// A player's profile photo, for people signed in to the app. The address carries a version (?v=...) that changes
// with every new photo, so it can be cached for a long time.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return new NextResponse(null, { status: 401 })
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return new NextResponse(null, { status: 404 })
  const { data } = await (createAdminClient() as any).from('profile_photos').select('data').eq('user_id', params.id).maybeSingle()
  const m = typeof data?.data === 'string' ? /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data.data) : null
  if (!m) return new NextResponse(null, { status: 404 })
  return new NextResponse(Buffer.from(m[1], 'base64'), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' } })
}
