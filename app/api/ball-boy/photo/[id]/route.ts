import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { photoFor } from '@/lib/ball-boy-server'

// A photo sent to Ball Boy: only for the person who sent it and the club people who can see that job.
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const jpeg = await photoFor(createAdminClient() as any, session.user.id, await loadTeamCaller(), params.id)
  if (!jpeg) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return new NextResponse(new Uint8Array(jpeg), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' } })
}
