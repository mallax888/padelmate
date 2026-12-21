import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { cleanCode, screenCode } from '@/lib/americano-live'

// The short code typed on a TV at /tv: which tournament's live screen to open. Only recent Americano and Mexicano
// tournaments (the last 30 days) can be found this way; it hands back nothing but the id.
export async function GET(request: Request) {
  const code = cleanCode(new URL(request.url).searchParams.get('code') ?? '')
  if (code.length !== 6) return NextResponse.json({ error: 'Type the 6-character code from the phone.' }, { status: 400 })
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  const { data } = await (createAdminClient() as any).from('tournaments').select('id').in('format', ['americano', 'mexicano']).gte('date', since).order('date', { ascending: false }).limit(500)
  const hit = ((data ?? []) as any[]).find(t => screenCode(t.id) === code)
  if (!hit) return NextResponse.json({ error: "That code doesn't match a tournament. Check it on the phone." }, { status: 404 })
  return NextResponse.json({ id: hit.id })
}
