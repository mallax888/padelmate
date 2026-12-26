import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { cleanShow } from '@/lib/club-tv'

// What the club TV shows between tournaments (Club settings → Club TV). The club team, inside their reach.
async function check(slug: unknown) {
  const caller = await loadTeamCaller()
  if (!caller) return { error: NextResponse.json({ error: 'Not authenticated' }, { status: 401 }) }
  if (caller.role !== 'admin' && caller.role !== 'staff') return { error: NextResponse.json({ error: 'Only the club team can change the club TV.' }, { status: 403 }) }
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return { error: NextResponse.json({ error: 'Unknown club.' }, { status: 400 }) }
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return { error: NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 }) }
  return { slug }
}

export async function GET(request: Request) {
  const c = await check(new URL(request.url).searchParams.get('venue'))
  if ('error' in c) return c.error
  const { data, error } = await (createAdminClient() as any).from('venue_settings').select('tv_screen').eq('venue_slug', c.slug).maybeSingle()
  return NextResponse.json({ show: cleanShow(data?.tv_screen), ready: !error })
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const c = await check(body?.venueSlug)
  if ('error' in c) return c.error
  const admin = createAdminClient() as any
  const show = cleanShow(body?.show)
  const { data: existing, error: readError } = await admin.from('venue_settings').select('venue_slug, tv_screen').eq('venue_slug', c.slug).maybeSingle()
  if (readError) return NextResponse.json({ error: "Club TV choices aren't switched on yet. Run the 080 database change first." }, { status: 503 })
  const { error } = existing
    ? await admin.from('venue_settings').update({ tv_screen: show, updated_at: new Date().toISOString() }).eq('venue_slug', c.slug)
    : await admin.from('venue_settings').insert({ venue_slug: c.slug, tv_screen: show })
  if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, show })
}
