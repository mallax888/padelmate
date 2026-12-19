import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { isRunBy, modeForRunBy } from '@/lib/owner-start'
import { VIEW_COOKIE, homePathFor } from '@/lib/view-mode'

// The owner's set-up answer: who runs the club day to day (database 059). Owners only, for clubs they cover. The app
// then opens where it fits: Today for an owner at the desk, Money for an owner with a manager.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (caller.role !== 'admin') return NextResponse.json({ error: 'Only an investor can answer that.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  const slug = b?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  if (!isRunBy(b.runBy)) return NextResponse.json({ error: 'Pick one.' }, { status: 400 })

  const admin = createAdminClient() as any
  const { data: existing, error: readError } = await admin.from('venue_settings').select('venue_slug').eq('venue_slug', slug).maybeSingle()
  const { error } = readError ? { error: readError }
    : existing ? await admin.from('venue_settings').update({ run_by: b.runBy, updated_at: new Date().toISOString() }).eq('venue_slug', slug)
    : await admin.from('venue_settings').insert({ venue_slug: slug, run_by: b.runBy })
  if (error) {
    if (/run_by/.test(error.message ?? '')) return NextResponse.json({ error: 'Run database update 059 first.' }, { status: 503 })
    console.error('Could not save who runs the club', slug, error)
    return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  }
  const mode = modeForRunBy(b.runBy)
  const res = NextResponse.json({ ok: true, next: homePathFor(mode) })
  res.cookies.set(VIEW_COOKIE, mode, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  return res
}
