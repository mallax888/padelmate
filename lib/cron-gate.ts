import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase-admin'
import { sendPushToUser } from '@/lib/push'
import { platformAdminEmails } from '@/lib/fee-changes'
import { gapWords } from '@/lib/game-reminder'

// The door to every timed job (app/api/cron). Two callers are let in: the database's own clock, which shows the key it
// made for itself (database 088), and the backups (GitHub, Vercel), which show CRON_SECRET. Returns null when the job
// should run, or the answer to send back.
//
// GitHub's free timer was the only clock until 088 and typically ran hours late. It is kept as a backup: it stands
// down while the database's clock is working, and it is what notices, and says so, when that clock stops.
const WATCHED = ['booking-reminders', 'release-unpaid-bookings', 'split-reminders']

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function cronGate(request: Request, job: string): Promise<NextResponse | null> {
  const admin = createAdminClient() as any
  const key = request.headers.get('x-timer-key')
  if (key) {
    const { data } = await admin.from('app_timer').select('key').maybeSingle()
    if (!data?.key || !same(key, data.key)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  } else {
    if (!process.env.CRON_SECRET) {
      // Distinct from a bad caller: otherwise every backup call would fail forever with nothing saying why.
      console.error(`CRON_SECRET is not set on this deployment: ${job} cannot run`)
      return NextResponse.json({ error: 'Server misconfigured: CRON_SECRET is not set' }, { status: 500 })
    }
    if (!same(request.headers.get('authorization') ?? '', `Bearer ${process.env.CRON_SECRET}`)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!WATCHED.includes(job)) return null
  // Vercel's own once-a-day call is a backup too; it says so in its name.
  const backup = !key && (new URL(request.url).searchParams.get('backup') === '1' || /vercel-cron/i.test(request.headers.get('user-agent') ?? ''))
  try {
    const { data, error } = await admin.rpc('timer_beat', { p_job: job, p_backup: backup })
    if (error || !data) return null // before database 088: run as always
    if (!data.run) return NextResponse.json({ ok: true, skipped: 'The main clock is on time.' })
    if (data.late) await tellLate(admin, data.gap)
  } catch (err) { console.error('Could not note the job run', job, err) }
  return null
}

// The people running PadelTech hear about it once a day at most: in the bell and on their phone.
async function tellLate(admin: any, gap: number) {
  const emails = platformAdminEmails()
  if (!emails.length) return
  const { data } = await admin.from('profiles').select('id, email').in('email', emails)
  const body = `The app\u2019s clock stopped for ${gapWords(gap)}, so some reminders went out late. The jobs have run again now.`
  await Promise.all(((data ?? []) as any[]).map(async p => {
    await admin.from('notifications').insert({ user_id: p.id, type: 'timer_late', message: body })
    await sendPushToUser(admin, p.id, { title: 'Reminders ran late', body, url: '/platform/launch' })
  }))
}
