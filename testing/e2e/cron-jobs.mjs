// Scheduled jobs: every job in app/api/cron is scheduled somewhere (vercel.json, or a GitHub Actions workflow for the
// ones that run more often than once a day), refuses a caller without the secret, and runs with it.
import { ok, done, BASE } from './kit.mjs'
import { readdirSync, readFileSync } from 'node:fs'
const jobs = readdirSync('app/api/cron')
const vercel = readFileSync('vercel.json', 'utf8')
const flows = readdirSync('.github/workflows').map(f => readFileSync(`.github/workflows/${f}`, 'utf8')).join('\n')
for (const j of jobs) {
  const where = [vercel.includes(`/api/cron/${j}"`) ? 'Vercel' : '', flows.includes(`/api/cron/${j}"`) ? 'GitHub' : ''].filter(Boolean)
  ok(`${j}: scheduled (${where.join(' + ') || 'nowhere'})`, where.length > 0)
  const no = await fetch(`${BASE}/api/cron/${j}`).then(r => r.status)
  ok(`${j}: refuses without the secret`, no === 401, String(no))
  const yes = await fetch(`${BASE}/api/cron/${j}`, { headers: { authorization: 'Bearer cron_test_padelmate' } })
  ok(`${j}: runs with it`, yes.status === 200, `${yes.status} ${(await yes.text()).slice(0, 120)}`)
}
await done(null)
