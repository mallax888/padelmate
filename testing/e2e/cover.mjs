// The cover page: owners and managers pick Player, Manager or Owner when they open the app; players never see it.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
const b = await chromium.launch()

const ow = await open(b, 'owner'); const op = ow.page
await op.goto(BASE + '/'); await op.waitForLoadState('networkidle')
ok('An owner opening the app lands on the cover page', new URL(op.url()).pathname === '/start' && await op.locator('[data-testid=cover]').count() === 1)
ok('…with Player, Manager and Owner', await op.locator('[data-testid=cover-player]').count() === 1 && await op.locator('[data-testid=cover-manager]').count() === 1 && await op.locator('[data-testid=cover-owner]').count() === 1)
ok("…each with a live line: next game, today's games, this week's money", /Next game|No game booked/.test(await op.locator('[data-testid=cover-player-line]').innerText().catch(() => ''))
  && /Today · \d+ game/.test(await op.locator('[data-testid=cover-manager-line]').innerText().catch(() => '')) && /This week · \$/.test(await op.locator('[data-testid=cover-owner-line]').innerText().catch(() => '')))
await op.locator('[data-testid=cover-manager]').click()
await op.waitForURL(/\/admin\/today/, { timeout: 15000 }).catch(() => {})
ok('Tapping Manager opens Today in Manager mode', op.url().includes('/admin/today') && (await op.context().cookies()).some(c => c.name === 'pc_view' && c.value === 'manager'))
await op.goto(BASE + '/'); await op.waitForLoadState('networkidle')
ok('Opening the app again shows the cover again', new URL(op.url()).pathname === '/start')
await op.locator('[data-testid=cover-remember]').check({ force: true })
await op.waitForTimeout(300)
await op.goto(BASE + '/'); await op.waitForLoadState('networkidle')
ok('"Always open where I left off" skips it, straight back to Manager', op.url().includes('/admin/today'))
await op.goto(BASE + '/start'); await op.waitForLoadState('networkidle')
await op.locator('[data-testid=cover-remember]').uncheck({ force: true })
await op.waitForTimeout(300)
await op.goto(BASE + '/'); await op.waitForLoadState('networkidle')
ok('Turning it off brings the cover back', new URL(op.url()).pathname === '/start')
await op.locator('[data-testid=cover-owner]').click()
await op.waitForURL(/\/admin\/money/, { timeout: 15000 }).catch(() => {})
ok('Tapping Owner opens Money', op.url().includes('/admin/money'))

const dk = await open(b, 'desk'); const dp = dk.page
await dp.goto(BASE + '/'); await dp.waitForLoadState('networkidle')
ok('A manager sees Player and Manager only, and no money', new URL(dp.url()).pathname === '/start' && await dp.locator('[data-testid=cover-owner]').count() === 0 && !/\$/.test(await dp.locator('[data-testid=cover]').innerText()))

const al = await open(b, 'alice'); const ap = al.page
await ap.goto(BASE + '/'); await ap.waitForLoadState('networkidle')
ok('A player never sees it: they open on their own page (LET\'S PLAY)', new URL(ap.url()).pathname === '/play')
await ap.goto(BASE + '/start'); await ap.waitForLoadState('networkidle')
ok('…even going to it directly', new URL(ap.url()).pathname === '/home')

const ph = (await open(b, 'owner', { ...devices['iPhone 13'] })).page
const r = await visit(ph, '/start')
ok('On a phone it fits, all three panels on screen at once or one short scroll', r.status === 200 && !r.wide)
ok('No page errors', [...ow.errors, ...dk.errors, ...al.errors].length === 0, [...ow.errors, ...dk.errors, ...al.errors].join(' | '))
await done(b)
