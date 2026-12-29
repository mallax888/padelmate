import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { syncClubs } from '@/lib/clubs-sync'
import { checkPhoto, checkTell, cleanNote } from '@/lib/ball-boy'
import { addMore, tell } from '@/lib/ball-boy-server'
import { loadTeamCaller } from '@/lib/team-server'

// Tell the club something ({ venueSlug, kind, what, courtId, bookingId, body, urgent, photo }), or add to one you sent ({ jobId, body, photo }).
export async function POST(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const body = await request.json().catch(() => ({})), admin = createAdminClient() as any, me = session.user.id
  const photo = body.photo ? checkPhoto(body.photo) : null
  if (body.photo && !photo) return NextResponse.json({ error: 'That photo could not be used. Try another one.' }, { status: 400 })
  if (body.jobId) {
    const r = await addMore(admin, me, String(body.jobId), cleanNote(body.body), photo)
    return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
  }
  const v = checkTell(body)
  if ('error' in v) return NextResponse.json({ error: v.error }, { status: 400 })
  // Only a club's own team can ask PadelTech; from anyone else it goes to the club.
  if (v.value.toPadelTech && !['staff', 'admin'].includes((await loadTeamCaller())?.role ?? '')) v.value.toPadelTech = false
  const r = await tell(admin, me, String(body.venueSlug ?? ''), v.value, photo)
  return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
