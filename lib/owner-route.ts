// The check every owner-only route makes: signed in, an owner, and the club is inside their reach.
import { NextResponse } from 'next/server'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'

export async function ownerForClub(venueSlug: unknown): Promise<{ callerId: string; slug: string } | { error: NextResponse }> {
  const caller = await loadTeamCaller()
  if (!caller) return { error: NextResponse.json({ error: 'Not authenticated' }, { status: 401 }) }
  if (caller.role !== 'admin') return { error: NextResponse.json({ error: 'Only an investor can do that.' }, { status: 403 }) }
  if (typeof venueSlug !== 'string' || !VENUES.some(v => v.slug === venueSlug)) return { error: NextResponse.json({ error: 'Unknown club.' }, { status: 400 }) }
  if (!covers(caller.reach, { kind: 'club', venueSlug })) return { error: NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 }) }
  return { callerId: caller.id, slug: venueSlug }
}
