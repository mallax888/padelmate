import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { syncClubs } from '@/lib/clubs-sync'
import { bookLesson, loadCoach } from '@/lib/lessons-server'

// Book a lesson: holds the coach and a court, unpaid until the player pays on the usual checkout (/api/create-checkout),
// and released like any unpaid booking if they don't.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const admin = createAdminClient() as any
  const coach = await loadCoach(admin, b.coachId)
  if (!coach) return NextResponse.json({ error: 'Coach not found' }, { status: 404 })
  const r = await bookLesson(admin, session.user.id, coach, b.date, b.time, b.minutes)
  if (!r.ok) return NextResponse.json({ error: (r as any).error }, { status: (r as any).status })
  const { data: court } = await admin.from('courts').select('name').eq('id', r.courtId).maybeSingle()
  return NextResponse.json({ bookingId: r.bookingId, courtName: court?.name ?? 'Court', price: r.price })
}
