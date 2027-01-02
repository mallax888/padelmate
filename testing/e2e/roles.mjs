// Player · Manager · Owner. Owners open on "Your money" and switch between all three; in Manager mode the
// daily pages show no dollar figure, owners included; managers switch Player · Manager only and see the takings but never the profit; players never
// see a switch. The answer to "Is the club making money?" follows the club's running costs.
import { execSync } from 'node:child_process'
import { chromium, open, visit, ok, done } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execSync(`psql -h /tmp -p 5434 -U postgres -d padel -tAqc "${q.replace(/"/g, '\\"')}"`).toString().trim()
const dollars = async page => (await page.locator('main').innerText()).match(/(NZ)?\$[  ]?\d[\d,]*(\.\d\d)?/g) ?? []
const b = await chromium.launch()

// Owner, on a computer
const o = await open(b, 'owner', { viewport: { width: 1440, height: 900 } }); const p = o.page
await visit(p, '/')
ok('Owner opens on the cover page', new URL(p.url()).pathname === '/start', p.url())
await p.click('[data-testid=cover-owner]'); await p.waitForURL(/\/admin\/money/, { timeout: 15000 }).catch(() => {}); await p.waitForLoadState('networkidle')
ok('…and Owner opens Money', p.url().includes('/admin/money'), p.url())
await p.locator('[data-testid=money-answer]').waitFor({ timeout: 10000 }).catch(() => {}) // the page draws just after the address changes
ok('Owner: the question is answered first', await p.locator('[data-testid=money-answer]').count() === 1)
await p.locator('aside [data-testid=view-card]').click()
ok('Owner: Viewing as card says Investor', (await p.locator('aside [data-testid=view-current]').innerText()).trim() === 'Investor')
ok('Owner: switch has Player, Manager and Owner', await p.locator('aside [data-testid=view-player]').count() === 1 && await p.locator('aside [data-testid=view-manager]').count() === 1 && await p.locator('aside [data-testid=view-owner]').count() === 1)
await p.keyboard.press('Escape')
ok('Computer: the page does not repeat the menu\'s Investor', await p.locator('main [data-testid=page-hello]').count() === 1 && await p.locator('main [data-testid=role-tag]:visible').count() === 0)
ok('Owner menu: Money, Suggestions, Club settings, Team', await p.locator('aside a[href="/admin/money"]', { hasText: 'Money' }).count() === 1 && await p.locator('aside a[href="/admin/suggestions"]').count() === 1 && await p.locator('aside').getByText('Club settings').count() === 1 && await p.locator('aside').getByText('Team', { exact: true }).count() === 1)

// Running costs drive the answer
sql(`delete from club_running_costs where venue_slug = '${CLUB}'`)
await visit(p, `/admin/money?venue=${CLUB}`)
ok('No running costs yet: asks for them', await p.locator('[data-testid=money-answer]').getAttribute('data-answer') === 'set-costs' && await p.locator('[data-testid=money-set-costs]').count() === 1)
// One paid game today, so this month has money in whatever the date (early in a month the test data has none yet).
sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) select 'a0000000-0000-0000-0000-000000000005', id, (now() at time zone 'Pacific/Auckland')::date, '06:00', '07:00', 60, 'confirmed', 60, 'card', 'roles-test' from courts where venue_slug = '${CLUB}' and name = 'Court 2' limit 1`)
sql(`insert into club_running_costs (venue_slug, monthly_cost, show_line) values ('${CLUB}', 1, true)`)
await visit(p, `/admin/money?venue=${CLUB}`)
ok('Tiny costs: Yes', await p.locator('[data-testid=money-answer]').getAttribute('data-answer') === 'yes', await p.locator('[data-testid=money-answer]').innerText())
sql(`update club_running_costs set monthly_cost = 900000 where venue_slug = '${CLUB}'`)
await visit(p, `/admin/money?venue=${CLUB}`)
ok('Huge costs: Not yet', await p.locator('[data-testid=money-answer]').getAttribute('data-answer') === 'not-yet')
sql(`delete from club_running_costs where venue_slug = '${CLUB}'`)
sql(`delete from bookings where notes = 'roles-test'`)

// Owner switches to Manager: the pages for running the day carry no money
await p.locator('aside [data-testid=view-card]').click(); await p.locator('aside [data-testid=view-manager]').click(); await p.waitForURL(/\/admin\/today/)
ok('Owner → Manager opens Today', p.url().includes('/admin/today'))
for (const path of ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/players']) {
  const r = await visit(p, `${path}${path.includes('?') ? '&' : '?'}venue=${CLUB}`)
  const m = await dollars(p)
  ok(`Owner in Manager mode ${path}: no dollar figures`, !r.broken && m.length === 0, m.slice(0, 5).join(', '))
}
await visit(p, `/admin?tab=reports&venue=${CLUB}`)
ok('Owner in Manager mode: Takings opens, as it does for a manager', await p.locator('[data-testid=takings-tab]').count() === 1, p.url())
await visit(p, `/admin?tab=xero&venue=${CLUB}`)
ok('Owner in Manager mode: Xero sends them back to Today', p.url().includes('/admin/today'), p.url())
await p.locator('aside [data-testid=view-card]').click(); await p.locator('aside [data-testid=view-owner]').click(); await p.waitForURL(/\/admin\/money/)
ok('Manager → Owner opens Money again', p.url().includes('/admin/money'))

// Player view, and an alert opens the manager's Today: the menu says Player, so the page says Manager
await p.context().addCookies([{ name: 'pc_view', value: 'player', url: new URL('/', p.url()).href }]); await visit(p, `/admin/today?venue=${CLUB}`)
ok('Computer, Player view on a club page: the page says Manager', (await p.locator('main [data-testid=role-tag]:visible').innerText().catch(() => '')).trim() === 'Manager')

// Owner, on a phone: four tabs for the money side
const ph = await open(b, 'owner', { viewport: { width: 390, height: 844 } })
await visit(ph.page, '/admin/money')
const tabs = await ph.page.locator('[data-testid=tab-bar]').innerText()
ok('Phone, Owner mode: Money · Ideas · Settings · Team · More', /Money[\s\S]*Ideas[\s\S]*Settings[\s\S]*Team[\s\S]*More/.test(tabs), tabs.replace(/\s+/g, ' '))
{ const at = await ph.page.evaluate(() => { const b = q => document.querySelector(`main ${q}`).getBoundingClientRect(), t = b('[data-testid=role-tag]'), d = b('[data-testid=page-date]'), h = b('[data-testid=page-hello]'); return [Math.round(h.right - t.right), Math.round((t.top + t.bottom - d.top - d.bottom) / 2)] }); ok('…at the right-hand edge, level with the date', at[0] === 0 && Math.abs(at[1]) <= 1, at.join()) }
ok('Phone, Owner mode: the page shows the Investor tag', (await ph.page.locator('main [data-testid=role-tag]').innerText()).trim().toLowerCase() === 'investor')
await ph.page.locator('[data-testid=me-button]').click()
await ph.page.locator('[data-testid=me-menu] [data-testid=view-card]').click()
ok('Phone, Owner mode: the switch is under your initials and opens from the bottom', await ph.page.locator('[role=dialog] [data-testid=view-owner]').count() === 1)
await ph.page.locator('[role=dialog] [data-testid=view-player]').click(); await ph.page.waitForURL(/\/home/)
ok('Phone: picking Player from your initials opens Home', ph.page.url().includes('/home'), ph.page.url())

// Manager
sql(`update profiles set sees_money = false where email = 'desk@test.nz'`)
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } })
await visit(d.page, '/')
ok('Manager opens on the cover page', new URL(d.page.url()).pathname === '/start', d.page.url())
await d.page.click('[data-testid=cover-manager]'); await d.page.waitForURL(/\/admin\/today/, { timeout: 15000 }).catch(() => {}); await d.page.waitForLoadState('networkidle')
ok('…and Manager opens Today', d.page.url().includes('/admin/today'), d.page.url())
await d.page.locator('aside [data-testid=view-card]').click()
ok('Manager switch: Player and Manager, no Owner', await d.page.locator('aside [data-testid=view-manager]').count() === 1 && await d.page.locator('[data-testid=view-admin]').count() === 0 && await d.page.locator('[data-testid=view-owner]').count() === 0)
await visit(d.page, '/admin/money')
ok('Manager (money not allowed) is sent away from Money', d.page.url().includes('/admin/today') && await d.page.locator('[data-testid=money-tab]').count() === 0, d.page.url())

// Player
const a = await open(b, 'alice', { viewport: { width: 1440, height: 900 } })
await visit(a.page, '/home')
ok('Player sees no switch', await a.page.locator('[data-testid^=view-]').count() === 0)
await visit(a.page, '/admin/money')
ok('Player is sent away from Money', !a.page.url().includes('/admin') && await a.page.locator('[data-testid=money-tab]').count() === 0, a.page.url())

sql(`update profiles set sees_money = true where email = 'desk@test.nz'`)
await done(b)
