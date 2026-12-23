import { NextResponse } from 'next/server'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { createAdminClient } from '@/lib/supabase-admin'
import { manualKeys } from '@/lib/launch-checklist'

// Tick or untick a hand-ticked launch step. Platform admins only; records who and when.
export async function POST(request: Request) {
  const caller = await loadTeamCaller()
  if (!caller) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
  if (!isPlatformAdmin(caller)) return NextResponse.json({ error: 'Only the platform admin can tick launch steps.' }, { status: 403 })
  const b = await request.json().catch(() => null)
  if (typeof b?.key !== 'string' || !manualKeys().includes(b.key) || typeof b?.done !== 'boolean') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const name = caller.name || caller.email || 'Someone'
  const at = new Date().toISOString()
  const row = b.done ? { key: b.key, done: true, done_by: caller.id, done_by_name: name, done_at: at } : { key: b.key, done: false, done_by: null, done_by_name: null, done_at: null }
  const { error } = await (createAdminClient() as any).from('launch_checklist').upsert(row, { onConflict: 'key' })
  if (error) return NextResponse.json({ error: 'Ticking steps needs the database update 077.' }, { status: 409 })
  return NextResponse.json({ ok: true, by: b.done ? name : null, at: b.done ? at : null })
}
