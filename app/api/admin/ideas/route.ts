import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { ownerForClub } from '@/lib/owner-route'
import { cleanSettings, isIdeaKind } from '@/lib/ideas'
import { endIdea, startIdea } from '@/lib/ideas-server'
import { syncClubs } from '@/lib/clubs-sync'

// "Try it for 4 weeks" on one of the five starter ideas (owners only). The amounts are checked against the few
// choices the card offers, so nothing else can be sent.
export async function POST(request: Request) {
  await syncClubs()
  const body = await request.json().catch(() => ({}))
  const who = await ownerForClub(body?.venueSlug)
  if ('error' in who) return who.error
  if (!isIdeaKind(body?.kind)) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const settings = cleanSettings(body.kind, body.settings)
  if (!settings) return NextResponse.json({ error: 'Pick one of the amounts shown.' }, { status: 400 })
  const r = await startIdea(createAdminClient() as any, who.slug, body.kind, settings, who.callerId)
  if (r.ok === false) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ ok: true })
}

// Keep an idea for good, or stop it from today.
export async function PATCH(request: Request) {
  await syncClubs()
  const body = await request.json().catch(() => ({}))
  const who = await ownerForClub(body?.venueSlug)
  if ('error' in who) return who.error
  if (body?.action !== 'keep' && body?.action !== 'stop') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const r = await endIdea(createAdminClient() as any, who.slug, String(body?.id ?? ''), body.action)
  if (r.ok === false) return NextResponse.json({ error: r.error }, { status: r.status })
  return NextResponse.json({ ok: true })
}
