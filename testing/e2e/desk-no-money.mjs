// A manager whose investor turned the money off sees none: no dollar figures on any page they can open, the owner's money pages don't open for
// them, and every money API refuses them.
import { execSync } from 'node:child_process'
import { chromium, open, visit, ok, done } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execSync(`psql -h /tmp -p 5434 -U postgres -d padel -tAqc "${q.replace(/"/g, '\\"')}"`).toString().trim()
const b = await chromium.launch()
sql(`update profiles set sees_money = false where email = 'desk@test.nz'`)
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } }); const p = d.page
for (const path of ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/players']) {
  const r = await visit(p, `${path}${path.includes('?') ? '&' : '?'}venue=${CLUB}`)
  const money = await p.locator('main').innerText().then(t => [...new Set(t.match(/(NZ)?\$[ \u00a0]?\d[\d,]*(\.\d\d)?/g) ?? [])])
  ok(`Desk ${path}: no dollar figures`, !r.broken && money.length === 0, money.slice(0, 6).join(', '))
}
for (const path of ['/admin?tab=analytics', '/admin?tab=reports', '/admin/report', '/admin/suggestions', '/admin/money', '/admin/numbers']) {
  await visit(p, path)
  const t = await p.locator('main').innerText()
  ok(`Desk ${path}: the owner's money page doesn't open`, !/Revenue|takings|Still to sell|Money &|Price ideas|Monthly report for/i.test(t) || /owner/i.test(t), t.slice(0, 100).replace(/\s+/g, ' '))
}
const api = async (path, method = 'GET', body) => p.evaluate(async ([u, m, bd]) => (await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, ...(bd ? { body: JSON.stringify(bd) } : {}) })).status, [path, method, body])
const calls = [
  ['/api/admin/numbers?venue=' + CLUB],
  ['/api/admin/gift-cards?venueSlug=' + CLUB + '&from=2026-01-01&to=2026-12-31'],
  ['/api/admin/running-costs', 'POST', { venueSlug: CLUB, monthly: 1 }],
  ['/api/admin/remind-shares', 'POST', { id: '00000000-0000-0000-0000-000000000000' }],
  ['/api/admin/price-tests', 'POST', { venueSlug: CLUB }],
  ['/api/admin/suggestions', 'POST', { venueSlug: CLUB }],
  ['/api/admin/offers', 'POST', { venueSlug: CLUB }],
]
for (const [u, m, bd] of calls) { const s = await api(u, m, bd); ok(`Desk ${m ?? 'GET'} ${u.split('?')[0]}: refused`, s === 401 || s === 403, String(s)) }
// A paid tournament they run: who paid, but not how much came in
const tid = sql(`set session_replication_role = replica; insert into tournaments (name, format, date, status, venue_slug, max_players, court_ids, signup_open, entry_cents) values ('No money cup', 'americano', current_date + 9, 'draft', '${CLUB}', 8, array['tak-1'], true, 3700) returning id`).split('\n')[0]
sql(`set session_replication_role = replica; insert into tournament_entries (tournament_id, user_id, status, amount_cents, paid_at) select '${tid}', id, 'paid', 3700, now() from profiles where email in ('alice@test.nz', 'ben@test.nz')`)
await visit(p, `/tournaments/${tid}`)
const cup = await p.locator('main').innerText()
ok('Desk: a tournament says who paid, not what was taken', await p.locator('[data-testid=entry-row]').count() === 2 && await p.locator('[data-testid=entries-taken]').count() === 0 && !/\$74|PAID \$/.test(cup), cup.slice(0, 200).replace(/\s+/g, ' '))
sql(`update profiles set sees_money = true where email = 'desk@test.nz'`)
await visit(p, `/tournaments/${tid}`)
ok('…and with the money on, they see the total', /\$74/.test(await p.locator('[data-testid=entries-taken]').innerText().catch(() => '')))
sql(`delete from tournaments where id = '${tid}'`)
await done(b)
