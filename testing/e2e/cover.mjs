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
// Never a dead end: Back, your picture with Sign out, and the side you were last on
const land = async (page, re) => { await page.waitForURL(re, { timeout: 15000 }).catch(() => {}); return re.test(page.url()) }
await visit(op, '/start')
ok('The side they were last on is marked', await op.locator('[data-testid=cover-owner] [data-testid=cover-last]').count() === 1 && await op.locator('[data-testid=cover-last]').count() === 1)
await op.locator('[data-testid=cover-back]').click()
ok('Back returns to that side', await land(op, /\/admin\/money/), op.url())
await visit(dp, '/start')
ok('Someone who never picked: no tag, and Back still works', await dp.locator('[data-testid=cover-last]').count() === 0)
await dp.locator('[data-testid=cover-back]').click()
ok('…a manager goes to Today', await land(dp, /\/admin\/today/), dp.url())
// On a computer the panels sit side by side; on a phone one under the other
const boxes = async page => Promise.all(['player', 'manager', 'owner'].map(m => page.locator(`[data-testid=cover-${m}]`).boundingBox()))
await visit(op, '/start'); const wide = await boxes(op), tall = await boxes(ph)
ok('Computer: three panels side by side', wide.every(x => Math.abs(x.y - wide[0].y) < 2) && wide[1].x > wide[0].x + wide[0].width && wide[2].x > wide[1].x + wide[1].width)
ok('Phone: one under the other', tall.every(x => Math.abs(x.x - tall[0].x) < 2) && tall[1].y > tall[0].y + tall[0].height)
const se = (await open(b, 'owner', { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } })).page
await visit(se, '/start')
const sw = await se.locator('label:has([data-testid=cover-remember])').boundingBox()
ok('iPhone SE: all three panels and the switch on screen without scrolling', sw.y + sw.height <= 667, String(Math.round(sw.y + sw.height)))
const dark = () => se.evaluate(() => document.documentElement.classList.contains('dark')), was = await dark()
await se.locator('[data-testid=cover-me]').click(); await se.locator('[data-testid=cover-theme]').click(); await se.waitForTimeout(300)
ok('Your picture: Light or dark switches', (await dark()) !== was)
await se.locator('[data-testid=cover-signout]').click()
ok('…and Sign out signs out', await land(se, /\/auth\/login/), se.url())
await se.goto(BASE + '/start'); ok('…for good', await land(se, /\/auth\/login/), se.url())
ok('No page errors', [...ow.errors, ...dk.errors, ...al.errors].length === 0, [...ow.errors, ...dk.errors, ...al.errors].join(' | '))
await done(b)
