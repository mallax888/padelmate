// Viewing as card + Admin view: Clubs and fees and the Launch checklist live only in Admin (platform admins), never in
// Manager or Investor; the card says which view you're in and opens a list; Admin is remembered.
import { chromium, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
const o = await open(b, 'owner')
const p = o.page
const sideHas = async label => (await p.locator('aside nav, aside').first().innerText()).includes(label)

await visit(p, '/admin/money')
ok('Investor: card says Viewing as Investor', (await p.locator('aside [data-testid=view-current]').innerText()).trim() === 'Investor')
ok('Investor: no Clubs and fees or Launch checklist in the menu', !(await sideHas('Clubs and fees')) && !(await sideHas('Launch checklist')))
await p.click('aside [data-testid=view-card]')
const rows = await p.locator('aside [data-testid^=view-]:is([role=menuitemradio])').allInnerTexts()
ok('The list shows Player, Manager, Investor and Admin, each with what it is for', rows.length === 4 && /Player[\s\S]*Book and play/.test(rows[0]) && /Admin[\s\S]*Clubs, fees and launch/.test(rows[3]), rows.join(' | '))
ok('The view you are in is ticked', await p.getAttribute('aside [data-testid=view-owner]', 'aria-checked') === 'true')
await p.keyboard.press('Escape')
ok('Escape closes the list', await p.locator('aside [data-testid=view-admin]').count() === 0)

await p.click('aside [data-testid=view-card]'); await p.click('aside [data-testid=view-admin]'); await p.waitForURL(/\/platform$/)
ok('Admin opens Clubs and fees', new URL(p.url()).pathname === '/platform')
await p.locator('[data-testid=admin-menu]').waitFor()
ok('Admin menu: Clubs and fees and Launch checklist only', await sideHas('Clubs and fees') && await sideHas('Launch checklist') && await p.locator('aside a[href="/admin/money"]').count() === 0)
ok('Card says Admin', (await p.locator('aside [data-testid=view-current]').innerText()).trim() === 'Admin')
await p.context().addCookies([{ name: 'pc_cover_skip', value: '1', url: 'http://localhost:3000' }]) // "Always open where I left off"
await visit(p, '/')
ok('Admin is remembered: the app opens on Clubs and fees', new URL(p.url()).pathname === '/platform', p.url())

// Phone in Admin view.
const ph = await open(b, 'owner', { viewport: { width: 375, height: 667 } })
await ph.page.context().addCookies([{ name: 'pc_view', value: 'admin', url: 'http://localhost:3000' }])
await visit(ph.page, '/platform')
const tabs = (await ph.page.locator('[data-testid=tab-bar]').innerText()).replace(/\s+/g, ' ')
ok('Phone, Admin: bottom bar is Clubs · Numbers · Ball Boy · Launch · More', /Clubs.*Numbers.*Ball Boy.*Launch.*More/.test(tabs), tabs)
ok('…with no words running into each other', await ph.page.locator('[data-testid=tab-bar] a, [data-testid=tab-bar] button').evaluateAll(e => e.every(x => [...x.querySelectorAll('span')].at(-1).getBoundingClientRect().width <= x.getBoundingClientRect().width)))
await ph.page.click('[data-testid=me-button]'); await ph.page.click('[data-testid=me-menu] [data-testid=view-card]')
ok('Phone: the list slides up from the bottom', await ph.page.locator('[role=dialog] [data-testid=view-admin]').count() === 1)
await ph.page.click('[role=dialog] [data-testid=view-owner]'); await ph.page.waitForURL(/\/admin\/money/)
const tabs2 = (await ph.page.locator('[data-testid=tab-bar]').innerText()).replace(/\s+/g, ' ')
ok('Phone: back to Investor, no admin tabs', !/Clubs|Launch/.test(tabs2), tabs2)
await ph.page.click('[data-testid=tab-more]')
ok('Phone, Investor: More has no Clubs and fees', !/Clubs and fees/.test(await ph.page.locator('[data-testid=more-menu]').innerText()))

// Back to Investor on the computer.
await p.context().clearCookies({ name: 'pc_cover_skip' })
await p.click('aside [data-testid=view-card]'); await p.click('aside [data-testid=view-owner]'); await p.waitForURL(/\/admin\/money/)
await p.locator('aside a[href="/admin/money"]').first().waitFor({ timeout: 10000 }).catch(() => {})
ok('Investor again: Money, no admin links', await p.locator('aside a[href="/admin/money"]').count() >= 1 && !(await sideHas('Clubs and fees')), String(await p.locator('aside a[href="/admin/money"]').count()) + ' ' + (await p.locator('aside').innerText()).replace(/\s+/g, ' ').slice(0, 200))

// Managers never get Admin, even with the cookie.
const d = await open(b, 'desk')
await d.page.context().addCookies([{ name: 'pc_view', value: 'admin', url: 'http://localhost:3000' }])
await visit(d.page, '/admin/today')
await d.page.click('aside [data-testid=view-card]')
ok('Manager: no Admin in the list', await d.page.locator('[data-testid=view-admin]').count() === 0)
ok('Manager: no admin menu even with an Admin cookie', await d.page.locator('[data-testid=admin-menu]').count() === 0)
ok('No page errors', o.errors.length === 0 && ph.errors.length === 0 && d.errors.length === 0, [...o.errors, ...ph.errors, ...d.errors].join(' | '))
await done(b)
