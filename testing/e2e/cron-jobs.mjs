// Scheduled jobs: every job in app/api/cron is scheduled somewhere (vercel.json for the once-a-day ones; the database's
// clock, with GitHub as the backup, for the rest), refuses a caller without the secret, and runs with it.
import { ok, done, BASE } from './kit.mjs'
import { readdirSync, readFileSync } from 'node:fs'
const jobs = readdirSync('app/api/cron')
const vercel = readFileSync('vercel.json', 'utf8')
const clock = readFileSync('supabase/migrations/088_on_time.sql', 'utf8') // the database's own clock
const flows = readdirSync('.github/workflows').map(f => readFileSync(`.github/workflows/${f}`, 'utf8')).join('\n')
for (const j of jobs) {
  const where = [vercel.includes(`/api/cron/${j}"`) ? 'Vercel' : '', clock.includes(`run_app_job(''${j}'')`) ? 'database' : '', flows.includes(`/api/cron/${j}"`) || flows.includes(`/api/cron/${j}?backup=1"`) ? 'GitHub' : ''].filter(Boolean)
  ok(`${j}: scheduled (${where.join(' + ') || 'nowhere'})`, where.length > 0)
  const no = await fetch(`${BASE}/api/cron/${j}`).then(r => r.status)
  ok(`${j}: refuses without the secret`, no === 401, String(no))
  const yes = await fetch(`${BASE}/api/cron/${j}`, { headers: { authorization: 'Bearer cron_test_padelmate' } })
  ok(`${j}: runs with it`, yes.status === 200, `${yes.status} ${(await yes.text()).slice(0, 120)}`)
}
ok('The jobs that must be on time run from the database\u2019s clock', ['booking-reminders', 'release-unpaid-bookings', 'split-reminders'].every(j => clock.includes(`run_app_job(''${j}'')`)))
await done(null)
