import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { VENUES } from '@/lib/venues'
import { deskAction } from '@/lib/hire-server'

// The front desk: gear handed out, rackets back, or undo a tap made by mistake.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Please log in again.' }, { status: 401 })
  if (caller.role !== 'admin' && caller.role !== 'staff') return NextResponse.json({ error: 'Only the club team can do that.' }, { status: 403 })
  const b = await request.json().catch(() => ({}))
  const slug = b?.venueSlug
  if (typeof slug !== 'string' || !VENUES.some(v => v.slug === slug)) return NextResponse.json({ error: 'Unknown club.' }, { status: 400 })
  if (!covers(caller.reach, { kind: 'club', venueSlug: slug })) return NextResponse.json({ error: 'That club is outside your reach.' }, { status: 403 })
  if (!['out', 'back', 'undo'].includes(b?.action) || typeof b?.hireId !== 'string') return NextResponse.json({ error: 'Something was missing. Please try again.' }, { status: 400 })
  const ok = await deskAction(createAdminClient(), slug, b.hireId, b.action)
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'That hire wasn’t found. Refresh and try again.' }, { status: 404 })
}
