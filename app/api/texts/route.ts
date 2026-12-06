import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { verifyStop } from '@/lib/sms-server'

// The "Stop texts" link in a reminder text: turns reminder texts off (or back on). Signed, so only the person's own link
// works; no login needed (they tapped it from a text).
export async function POST(request: Request) {
  const b = await request.json().catch(() => ({}))
  if (!verifyStop(b?.u, b?.s) || typeof b?.on !== 'boolean') return NextResponse.json({ error: 'That link is not valid.' }, { status: 400 })
  const { error } = await (createAdminClient() as any).from('profiles').update({ sms_reminders: b.on }).eq('id', b.u)
  if (error) return NextResponse.json({ error: 'Could not save. Please try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, on: b.on })
}
