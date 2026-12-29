import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadTeamCaller } from '@/lib/team-server'
import { checkPhoto, cleanNote } from '@/lib/ball-boy'
import { act, openJob, type Act } from '@/lib/ball-boy-server'

const ACTS: Act[] = ['take', 'sorted', 'reply']
// The club's side of Ball Boy. Who may see and do what is checked in lib/ball-boy-server.ts (mayRun), job by job.
const caller = async () => { const c = await loadTeamCaller(); return c && ['staff', 'admin'].includes(c.role) ? c : null }

export async function GET(request: Request) {
  const c = await caller()
  if (!c) return NextResponse.json({ error: 'Not authorized' }, { status: 401 })
  const r = await openJob(createAdminClient() as any, c, new URL(request.url).searchParams.get('job'))
  return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json({ job: r })
}
export async function POST(request: Request) {
  const c = await caller()
  if (!c) return NextResponse.json({ error: 'Not authorized' }, { status: 401 })
  const body = await request.json().catch(() => ({})), what = ACTS.find(a => a === body.act)
  if (!what) return NextResponse.json({ error: 'Pick what to do.' }, { status: 400 })
  const photo = body.photo ? checkPhoto(body.photo) : null
  if (body.photo && !photo) return NextResponse.json({ error: 'That photo could not be used. Try another one.' }, { status: 400 })
  const r = await act(createAdminClient() as any, c, body.job, what, cleanNote(body.reply), photo)
  return 'error' in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r)
}
