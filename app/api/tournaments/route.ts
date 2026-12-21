import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { createTournament } from '@/lib/tournament-server'
import { updateSignup } from '@/lib/tournament-signup-server'

// Set up a tournament. Club staff only, and only at the clubs they look after.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const result = await createTournament(createAdminClient(), caller, {
    name: typeof b.name === 'string' ? b.name : '', format: typeof b.format === 'string' ? b.format : '', venueSlug: typeof b.venueSlug === 'string' ? b.venueSlug : '',
    date: typeof b.date === 'string' ? b.date : '', courtIds: Array.isArray(b.courtIds) ? b.courtIds.filter((x: unknown) => typeof x === 'string') : [],
    pointsToWin: b.pointsToWin, totalRounds: b.totalRounds, settings: b.settings,
    playerIds: Array.isArray(b.playerIds) ? b.playerIds.filter((x: unknown) => typeof x === 'string') : [],
    guestNames: Array.isArray(b.guestNames) ? b.guestNames.filter((x: unknown) => typeof x === 'string') : [],
  })
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status })
  // Sign-ups opened at the same time (database 075). The tournament exists either way; say if this part didn't save.
  if (b.signup && typeof b.signup === 'object' && b.signup.signupOpen) {
    const s = await updateSignup(createAdminClient() as any, caller, result.id, { ...b.signup, startTime: b.startTime })
    if ('error' in s) return NextResponse.json({ ok: true, id: result.id, warning: s.error })
  } else if (typeof b.startTime === 'string' && /^\d{2}:\d{2}$/.test(b.startTime)) {
    // The start time picked on the first step, kept even without sign-ups (ignored before database 075).
    await (createAdminClient() as any).from('tournaments').update({ start_time: b.startTime }).eq('id', result.id)
  }
  return NextResponse.json({ ok: true, id: result.id })
}
