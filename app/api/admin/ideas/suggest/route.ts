import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { isManagerRole } from '@/lib/view-mode'
import { ideaCopy, isIdeaKind, DEFAULTS } from '@/lib/ideas'
import { firstName, noteOwners } from '@/lib/owner-notes-server'
import { syncClubs } from '@/lib/clubs-sync'

// A manager's "Suggest to owner": saved for the owner's Ideas page and a bell note to the club's owners. Nothing
// changes at the club until an owner taps Try it.
export async function POST(request: Request) {
  await syncClubs()
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (!isManagerRole(caller.role)) return NextResponse.json({ error: 'Only the club team can suggest ideas.' }, { status: 403 })
  const body = await request.json().catch(() => ({}))
  if (typeof body?.venueSlug !== 'string' || !VENUES.some(v => v.slug === body.venueSlug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: body.venueSlug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  if (!isIdeaKind(body?.kind)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const admin = createAdminClient() as any
  const { data: already } = await admin.from('idea_suggestions').select('id').eq('venue_slug', body.venueSlug).eq('kind', body.kind).eq('status', 'waiting').limit(1)
  if (already?.length) return NextResponse.json({ ok: true, already: true })
  const { error } = await admin.from('idea_suggestions').insert({ venue_slug: body.venueSlug, kind: body.kind, suggested_by: caller.id })
  if (error) return NextResponse.json({ error: "Ideas aren't switched on yet. Run the 064 database change first." }, { status: 503 })
  const title = ideaCopy(body.kind, DEFAULTS[body.kind as keyof typeof DEFAULTS], '$').tag.toLowerCase()
  await noteOwners(admin, body.venueSlug, `${firstName(caller.name)} suggests trying ${title}. Have a look in Ideas.`, { type: 'idea_suggestion', byId: caller.id })
  return NextResponse.json({ ok: true })
}
