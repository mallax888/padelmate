import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { syncClubs } from '@/lib/clubs-sync'
import { loadCoach, lessonTimes } from '@/lib/lessons-server'

// The free start times for a lesson: the coach and a court both free for the whole lesson.
export async function GET(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const u = new URL(request.url)
  const admin = createAdminClient() as any
  const coach = await loadCoach(admin, u.searchParams.get('coach'))
  if (!coach || !coach.active) return NextResponse.json({ error: 'Coach not found' }, { status: 404 })
  const times = await lessonTimes(admin, coach, u.searchParams.get('date') ?? '', Number(u.searchParams.get('minutes')))
  return NextResponse.json({ times: times.map(t => t.time) })
}
