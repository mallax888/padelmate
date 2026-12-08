import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { ownerForClub } from '@/lib/owner-route'
import { addDays, SNOOZE_DAYS } from '@/lib/insights'
import { venueClock } from '@/lib/today'
import { syncClubs } from '@/lib/clubs-sync'

// "Not now": hides one of the club's suggestions for 30 days.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const body = await request.json().catch(() => ({}))
  const who = await ownerForClub(body?.venueSlug)
  if ('error' in who) return who.error
  const key = typeof body?.key === 'string' && /^[a-z]+(:[\w:.-]+)?$/.test(body.key) && body.key.length <= 80 ? body.key : null
  if (!key) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const until = addDays(venueClock(who.slug, Date.now()).date, SNOOZE_DAYS)
  const { error } = await (createAdminClient() as any).from('suggestion_snoozes').upsert({ venue_slug: who.slug, key, until }, { onConflict: 'venue_slug,key' })
  if (error) return NextResponse.json({ error: "Suggestions aren't switched on yet. Run the 050 database change first." }, { status: 503 })
  return NextResponse.json({ ok: true })
}
