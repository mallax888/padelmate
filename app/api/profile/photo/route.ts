import { withLink } from '@/lib/notify-links'
import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase-server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { covers } from '@/lib/team'
import { isManagerRole } from '@/lib/view-mode'
import { tableMissing } from '@/lib/regulars'

const MAX = 300_000 // characters of the data address: a 400 × 400 photo is usually 30–60 KB

// Add or change your own photo. The phone has already made it a small square JPEG; here it is only checked.
export async function POST(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const b = await request.json().catch(() => ({}))
  const data = typeof b?.data === 'string' ? b.data : ''
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data)
  if (!m || data.length > MAX) return NextResponse.json({ error: 'That photo is too big or not a picture. Try another one.' }, { status: 400 })
  const bytes = Buffer.from(m[1], 'base64')
  if (bytes.length < 500 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return NextResponse.json({ error: 'That photo is not a picture we can use.' }, { status: 400 })
  const admin = createAdminClient() as any
  const userId = session.user.id
  const { error } = await admin.from('profile_photos').upsert({ user_id: userId, data, updated_at: new Date().toISOString() })
  if (error) {
    console.error('Could not save a profile photo (if the table is missing, the 066 database change has not been run)', error)
    return NextResponse.json({ error: tableMissing(error) ? "Photos aren't ready yet. Please try again soon." : 'Could not save your photo. Please try again.' }, { status: 503 })
  }
  const url = `/api/photo/${userId}?v=${Date.now()}`
  await admin.from('profiles').update({ avatar_url: url }).eq('id', userId)
  return NextResponse.json({ ok: true, url })
}

// Remove a photo: your own, or (for the club team) a player's photo at their club that shouldn't be there.
export async function DELETE(request: Request) {
  const { data: { session } } = await createServerClient().auth.getSession()
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  const target = new URL(request.url).searchParams.get('userId') ?? session.user.id
  if (!/^[0-9a-f-]{36}$/i.test(target)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const admin = createAdminClient() as any
  const byTeam = target !== session.user.id
  if (byTeam) {
    const caller = await loadTeamCaller()
    const { data: p } = await admin.from('profiles').select('home_venue_slug').eq('id', target).maybeSingle()
    const ok = !!caller && isManagerRole(caller.role) && (p?.home_venue_slug ? covers(caller.reach, { kind: 'club', venueSlug: p.home_venue_slug }) : caller.reach.venueSlug === null && caller.reach.country === null)
    if (!ok) return NextResponse.json({ error: 'Only the player or their club can remove this photo.' }, { status: 403 })
  }
  await admin.from('profile_photos').delete().eq('user_id', target)
  await admin.from('profiles').update({ avatar_url: null }).eq('id', target)
  if (byTeam) await admin.from('notifications').insert({ user_id: target, type: withLink('photo_removed', `/players/${target}`), message: 'Your club removed your profile photo. You can add a different one on your profile.' })
  return NextResponse.json({ ok: true })
}
