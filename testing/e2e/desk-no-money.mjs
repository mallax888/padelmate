// Front desk never sees money: no dollar figures on any page they can open, the owner's money pages don't open for
// them, and every money API refuses them.
import { chromium, open, visit, ok, done } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const b = await chromium.launch()
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } }); const p = d.page
for (const path of ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/players']) {
  const r = await visit(p, `${path}${path.includes('?') ? '&' : '?'}venue=${CLUB}`)
  const money = await p.locator('main').innerText().then(t => [...new Set(t.match(/(NZ)?\$[ \u00a0]?\d[\d,]*(\.\d\d)?/g) ?? [])])
  ok(`Desk ${path}: no dollar figures`, !r.broken && money.length === 0, money.slice(0, 6).join(', '))
}
for (const path of ['/admin?tab=analytics', '/admin?tab=reports', '/admin/report', '/admin/suggestions']) {
  await visit(p, path)
  const t = await p.locator('main').innerText()
  ok(`Desk ${path}: the owner's money page doesn't open`, !/Revenue|takings|Still to sell|Money &|Price ideas|Monthly report for/i.test(t) || /owner/i.test(t), t.slice(0, 100).replace(/\s+/g, ' '))
}
const api = async (path, method = 'GET', body) => p.evaluate(async ([u, m, bd]) => (await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, ...(bd ? { body: JSON.stringify(bd) } : {}) })).status, [path, method, body])
const calls = [
  ['/api/admin/gift-cards?venueSlug=' + CLUB + '&from=2026-01-01&to=2026-12-31'],
  ['/api/admin/running-costs', 'POST', { venueSlug: CLUB, monthly: 1 }],
  ['/api/admin/remind-shares', 'POST', { id: '00000000-0000-0000-0000-000000000000' }],
  ['/api/admin/price-tests', 'POST', { venueSlug: CLUB }],
  ['/api/admin/suggestions', 'POST', { venueSlug: CLUB }],
  ['/api/admin/offers', 'POST', { venueSlug: CLUB }],
]
for (const [u, m, bd] of calls) { const s = await api(u, m, bd); ok(`Desk ${m ?? 'GET'} ${u.split('?')[0]}: refused`, s === 401 || s === 403, String(s)) }
await done(b)
