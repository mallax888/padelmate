// Player · Manager · Owner. Owners open on "Your money" and switch between all three; in Manager mode nobody sees a
// dollar figure, owners included; managers switch Player · Manager only and never reach Your money; players never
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
ok('Owner opens on Your money', p.url().includes('/admin/money'), p.url())
ok('Owner: the question is answered first', await p.locator('[data-testid=money-answer]').count() === 1)
ok('Owner: switch has Player, Manager and Owner', await p.locator('aside [data-testid=view-player]').count() === 1 && await p.locator('aside [data-testid=view-manager]').count() === 1 && await p.locator('aside [data-testid=view-owner]').count() === 1)
ok('Owner menu: Your money, Reports, Team, Club settings', await p.locator('aside').getByText('Your money').count() === 1 && await p.locator('aside').getByText('Club settings').count() === 1 && await p.locator('aside').getByText('Team', { exact: true }).count() === 1)

// Running costs drive the answer
sql(`delete from club_running_costs where venue_slug = '${CLUB}'`)
await visit(p, `/admin/money?venue=${CLUB}`)
ok('No running costs yet: asks for them', await p.locator('[data-testid=money-answer]').getAttribute('data-answer') === 'set-costs' && await p.locator('[data-testid=money-set-costs]').count() === 1)
sql(`insert into club_running_costs (venue_slug, monthly_cost, show_line) values ('${CLUB}', 1, true)`)
await visit(p, `/admin/money?venue=${CLUB}`)
ok('Tiny costs: Yes', await p.locator('[data-testid=money-answer]').getAttribute('data-answer') === 'yes', await p.locator('[data-testid=money-answer]').innerText())
sql(`update club_running_costs set monthly_cost = 900000 where venue_slug = '${CLUB}'`)
await visit(p, `/admin/money?venue=${CLUB}`)
ok('Huge costs: Not yet, with a per-day figure', await p.locator('[data-testid=money-answer]').getAttribute('data-answer') === 'not-yet' && /a day for the rest of/.test(await p.locator('[data-testid=money-answer]').innerText()))
sql(`delete from club_running_costs where venue_slug = '${CLUB}'`)

// Owner switches to Manager: no money anywhere they can go
await p.locator('aside [data-testid=view-manager]').click(); await p.waitForURL(/\/admin\/today/)
ok('Owner → Manager opens Today', p.url().includes('/admin/today'))
for (const path of ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/players']) {
  const r = await visit(p, `${path}${path.includes('?') ? '&' : '?'}venue=${CLUB}`)
  const m = await dollars(p)
  ok(`Owner in Manager mode ${path}: no dollar figures`, !r.broken && m.length === 0, m.slice(0, 5).join(', '))
}
await visit(p, `/admin?tab=reports&venue=${CLUB}`)
ok('Owner in Manager mode: Reports sends them back to Today', p.url().includes('/admin/today'), p.url())
await p.locator('aside [data-testid=view-owner]').click(); await p.waitForURL(/\/admin\/money/)
ok('Manager → Owner opens Your money again', p.url().includes('/admin/money'))

// Owner, on a phone: four tabs for the money side
const ph = await open(b, 'owner', { viewport: { width: 390, height: 844 } })
await visit(ph.page, '/admin/money')
const tabs = await ph.page.locator('[data-testid=tab-bar]').innerText()
ok('Phone, Owner mode: Money · Reports · Settings · Team · More', /Money[\s\S]*Reports[\s\S]*Settings[\s\S]*Team[\s\S]*More/.test(tabs), tabs.replace(/\s+/g, ' '))
ok('Phone, Owner mode: the switch is on the page', await ph.page.locator('main [data-testid=view-owner]').count() === 1)

// Manager
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } })
await visit(d.page, '/')
ok('Manager opens on Today', d.page.url().includes('/admin/today'), d.page.url())
ok('Manager switch: Player and Manager, no Owner', await d.page.locator('aside [data-testid=view-manager]').count() === 1 && await d.page.locator('[data-testid=view-owner]').count() === 0)
await visit(d.page, '/admin/money')
ok('Manager is sent away from Your money', d.page.url().includes('/admin/today') && await d.page.locator('[data-testid=money-home]').count() === 0, d.page.url())

// Player
const a = await open(b, 'alice', { viewport: { width: 1440, height: 900 } })
await visit(a.page, '/home')
ok('Player sees no switch', await a.page.locator('[data-testid^=view-]').count() === 0)
await visit(a.page, '/admin/money')
ok('Player is sent away from Your money', !a.page.url().includes('/admin') && await a.page.locator('[data-testid=money-home]').count() === 0, a.page.url())

await done(b)
