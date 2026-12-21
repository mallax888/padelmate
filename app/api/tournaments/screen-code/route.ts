import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { cleanCode, screenCode } from '@/lib/americano-live'

// The short code typed on a TV at /tv: which tournament's live screen to open. Finds any tournament that is still
// being set up or played (whatever its date), or one from the last 30 days; it hands back nothing but the id.
export async function GET(request: Request) {
  const code = cleanCode(new URL(request.url).searchParams.get('code') ?? '')
  if (code.length !== 6) return NextResponse.json({ error: 'Type the 6-character code from the phone.' }, { status: 400 })
  const db = createAdminClient() as any
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  const [running, recent] = await Promise.all([
    db.from('tournaments').select('id').in('status', ['draft', 'in_progress']).limit(2000),
    db.from('tournaments').select('id').gte('date', since).limit(2000),
  ])
  const ids = [...((running.data ?? []) as any[]), ...((recent.data ?? []) as any[])].map(t => t.id as string)
  const hit = ids.find(id => screenCode(id) === code)
  if (!hit) return NextResponse.json({ error: "That code doesn't match a tournament. Check it on the phone." }, { status: 404 })
  return NextResponse.json({ id: hit })
}
