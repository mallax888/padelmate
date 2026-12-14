import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { ownerForClub } from '@/lib/owner-route'
import { loadSuggestions } from '@/lib/insights-server'
import { addDays, newTestDates } from '@/lib/insights'
import { venueClock } from '@/lib/today'
import { syncClubs } from '@/lib/clubs-sync'

const NOT_READY = NextResponse.json({ error: "Price tests aren't switched on yet. Run the 050 database change first." }, { status: 503 })

// "Try it for 4 weeks": starts the price test behind one of the club's suggestions. The test is worked out again
// here from the club's own bookings (only the suggestion's key comes from the browser), so a made-up price can't be sent.
export async function POST(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const body = await request.json().catch(() => ({}))
  const who = await ownerForClub(body?.venueSlug)
  if ('error' in who) return who.error
  const admin = createAdminClient() as any
  const nowMs = Date.now()
  const loaded = await loadSuggestions(admin, who.slug, nowMs)
  if (!loaded.ready) return NOT_READY
  const s = loaded.suggestions.find(x => x.key === body?.key)
  if (!s || !s.test) return NextResponse.json({ error: 'That suggestion has changed. Refresh the page and try again.' }, { status: 409 })
  const { error } = await admin.from('price_tests').insert({ venue_slug: who.slug, ...s.test, ...newTestDates(loaded.today), status: 'trying', created_by: who.callerId })
  if (error) return NextResponse.json({ error: 'Could not start the test. Please try again.' }, { status: 500 })
  return NextResponse.json({ ok: true })
}

// Keep a test's price for good, or stop it (prices go back from today).
export async function PATCH(request: Request) {
  await syncClubs() // clubs approved since this copy was built (lib/clubs-sync.ts)
  const body = await request.json().catch(() => ({}))
  const who = await ownerForClub(body?.venueSlug)
  if ('error' in who) return who.error
  if (body?.action !== 'keep' && body?.action !== 'stop') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const admin = createAdminClient() as any
  const { data: t, error: readError } = await admin.from('price_tests').select('id, status, starts_on').eq('id', String(body?.id ?? '')).eq('venue_slug', who.slug).maybeSingle()
  if (readError) return NOT_READY
  if (!t || t.status === 'stopped') return NextResponse.json({ error: 'That test has already ended.' }, { status: 404 })
  const today = venueClock(who.slug, Date.now()).date
  const yesterday = addDays(today, -1)
  const fields = body.action === 'keep'
    ? { status: 'kept', ends_on: null }
    : { status: 'stopped', ends_on: yesterday < t.starts_on ? addDays(t.starts_on, -1) : yesterday }
  const { error } = await admin.from('price_tests').update(fields).eq('id', t.id)
  if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  // A happy hour (Ideas) runs as a price test: keeping or stopping the test does the same to the idea.
  await admin.from('club_ideas').update(fields).eq('price_test_id', t.id).then(() => null, () => null)
  return NextResponse.json({ ok: true })
}
