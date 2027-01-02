// The club investor dashboard: six headline numbers, how full by day and hour, where the money comes from, budget,
// new players sticking; the same court and coaching money as the Money tab; Download; the Budget tile; investors only.
import { chromium, devices, open, visit, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const savedBudget = sql(`select coalesce(budget::text, 'null') from venue_settings where venue_slug = '${CLUB}'`)
sql(`update venue_settings set budget = null where venue_slug = '${CLUB}'`)
const thisMonth = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM')`)

const b = await chromium.launch()
const o = await open(b, 'owner'); const op = o.page
await visit(op, `/admin/numbers?venue=${CLUB}`)
ok('Numbers: opens for the investor', await op.locator('[data-testid=numbers]').count() === 1)
ok('…with the six headline numbers', (await Promise.all(['revenue', 'full', 'per-hour', 'players', 'back', 'profit'].map(k => op.locator(`[data-testid=numbers-${k}]`).count()))).every(c => c === 1))
ok('…how full by day and hour, busiest and quietest, and each court', await op.locator('[data-testid=numbers-heat] table td').count() > 20 && await op.locator('[data-testid=numbers-stretches]').count() === 1 && await op.locator('[data-testid=numbers-courts] span').count() >= 1)
// The blues, on last month with three games of its own (this month may be a day old)
{ const day = n => `((date_trunc('month', now() at time zone 'Pacific/Auckland') - interval '1 month')::date + ${n})`, court = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1`)
  for (const [d, h] of [[7, 11], [14, 11], [7, 15]]) sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) select id, '${court}', ${day(d)}, make_time(${h}, 0, 0), make_time(${h + 1}, 0, 0), 60, 'confirmed', 0, 'counter', 'heat-test' from profiles where email = 'alice@test.nz'`)
  const h = await open(b, 'owner', { viewport: { width: 1280, height: 900 }, colorScheme: 'light' }), p = h.page; await visit(p, `/admin/numbers?venue=${CLUB}&p=last`)
  const look = () => p.locator('[data-testid=numbers-heat] td[data-pct]').evaluateAll(e => { const c = e.filter(x => Number(x.dataset.pct) > 0).sort((a, b) => b.dataset.pct - a.dataset.pct), bg = x => getComputedStyle(x).backgroundColor; return c.length > 1 ? [c[0].dataset.pct, bg(c[0]), bg(c[c.length - 1]), getComputedStyle(c[0]).color] : null })
  const light = await look(); await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(300); const dark = await look()
  ok('The busiest hour is the deepest blue and quieter ones paler, the same in light and dark, and the key says how full it was', !!light && light[1] === 'rgb(29, 95, 224)' && light[2] !== light[1] && String(light) === String(dark) && new RegExp(`Busiest, ${light[0]}% full`).test(await p.locator('[data-testid=numbers-heat-key]').innerText()), `${light} / ${dark}`)
  await h.ctx.close(); sql(`delete from bookings where notes = 'heat-test'`) }
ok('…where the money comes from, budget, and whether new players stick', await op.locator('[data-testid=numbers-streams]').count() === 1 && await op.locator('[data-testid=numbers-budget] svg').count() === 1 && await op.locator('[data-testid=numbers-cohorts] tbody tr').count() === 4)
ok('…the blue header leads with revenue, and the page still has its name for screen readers', await op.locator('[data-testid=page-hero] [data-testid=numbers-revenue]').count() === 1 && /^Numbers/.test(((await op.locator('main h1').first().textContent()) ?? '').trim()))
ok('…no budget yet: a link to set one', await op.locator('[data-testid=numbers-set-budget]').count() >= 1)

// The same court and coaching money as the Money tab, this month
const api = await op.evaluate(async c => (await fetch(`/api/admin/numbers?venue=${c}&p=month`)).json(), CLUB)
const onCourt = (api.revenue?.streams ?? []).filter(s => s.key === 'courts' || s.key === 'coaching').reduce((t, s) => t + s.amount, 0)
await visit(op, `/admin/money?venue=${CLUB}&p=month`)
const hero = Number((await op.locator('[data-testid=money-hero-amount]').innerText()).replace(/[^\d.]/g, ''))
ok('Court and coaching money matches the Money tab this month', Math.abs(hero - onCourt) < 0.01, `${hero} vs ${onCourt}`)
ok('Money: Go deeper links to Numbers', await op.locator('[data-testid=money-deeper] a[href*="/admin/numbers"]').count() === 1)

// Periods and Download
await visit(op, `/admin/numbers?venue=${CLUB}`)
await op.locator('[data-testid=numbers-last]').click(); await op.waitForURL(/p=last/, { timeout: 10000 }).catch(() => {})
ok('Last month: the period switch works', /p=last/.test(op.url()) && (await op.locator('[data-testid=numbers-last]').getAttribute('aria-current')) === 'true')
const csv = await op.evaluate(async c => { const r = await fetch(`/api/admin/numbers?venue=${c}&p=month&format=csv`); return { type: r.headers.get('content-type'), body: await r.text() } }, CLUB)
ok('Download: a spreadsheet with every number', /text\/csv/.test(csv.type) && /Revenue per available court hour/.test(csv.body) && /Income by stream/.test(csv.body))

// Budget in Club settings
await visit(op, `/admin/setup?venue=${CLUB}&open=budget`)
await op.locator('[data-testid=budget-settings]').waitFor({ timeout: 10000 }).catch(() => {})
await op.fill('[data-testid=budget-same]', '1000'); await op.click('[data-testid=budget-fill]'); await op.click('[data-testid=budget-save]'); await op.waitForTimeout(1200)
ok('Budget: "Same every month" fills twelve months and saves', sql(`select budget->>'${thisMonth}' from venue_settings where venue_slug = '${CLUB}'`) === '1000' && Number(sql(`select count(*) from jsonb_object_keys((select budget from venue_settings where venue_slug = '${CLUB}'))`)) === 12)
await visit(op, `/admin/numbers?venue=${CLUB}`)
ok('…and Numbers compares revenue with it', /(ahead of|behind) budget/.test(await op.locator('[data-testid=numbers-revenue]').innerText()))
ok('Budget: a bad amount is refused', (await op.evaluate(async c => (await fetch('/api/admin/budget', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, budget: { '2027-13': 5 } }) })).status, CLUB)) === 400)

// Investors only
sql(`update profiles set sees_money = false where email = 'desk@test.nz'`)
const d = await open(b, 'desk')
await d.page.goto(`${BASE}/admin/numbers?venue=${CLUB}`); await d.page.waitForURL(u => !/\/admin\/numbers/.test(String(u)), { timeout: 15000 }).catch(() => {})
ok('A manager with the money off is sent away from Numbers (and sees none of it)', !/\/admin\/numbers/.test(d.page.url()) && await d.page.locator('[data-testid=numbers]').count() === 0, d.page.url())
ok('…and the numbers API refuses them', (await d.page.evaluate(async c => (await fetch(`/api/admin/numbers?venue=${c}`)).status, CLUB)) === 403)
sql(`update profiles set sees_money = true where email = 'desk@test.nz'`)
ok('…and a manager cannot set the budget', (await d.page.evaluate(async c => (await fetch('/api/admin/budget', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, budget: {} }) })).status, CLUB)) === 403)
const a = await open(b, 'alice')
ok('A player gets nothing', (await a.page.evaluate(async c => (await fetch(`/api/admin/numbers?venue=${c}`)).status, CLUB)) >= 401)

// Phone
const ph = await open(b, 'owner', devices['iPhone SE'])
await visit(ph.page, `/admin/numbers?venue=${CLUB}`)
ok('Phone: fits the screen, with busiest and quietest instead of the grid', await ph.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await ph.page.locator('[data-testid=numbers-heat] table').isHidden() && await ph.page.locator('[data-testid=numbers-stretches]').isVisible())

sql(`update venue_settings set budget = ${savedBudget === 'null' ? 'null' : `'${savedBudget}'::jsonb`} where venue_slug = '${CLUB}'`)
await done(b)
