// Launch checklist: the platform admin sees every section, ticks a hand step (saved with who), can't tick an Auto
// step by hand, and gets a reason; nobody else can open it or tick anything.
import { chromium, open, visit, ok, done } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
sql(`delete from launch_checklist`)
const b = await chromium.launch()

const o = await open(b, 'owner')
await visit(o.page, '/platform')
ok('Clubs and fees links to the checklist', await o.page.isVisible('[data-testid=launch-link]'))
await o.page.click('[data-testid=launch-link]'); await o.page.waitForSelector('[data-testid=launch-checklist]')
ok('Opens the checklist page', o.page.url().endsWith('/platform/launch'))
const titles = (await o.page.locator('[data-testid=launch-section] h2').allInnerTexts()).map(t => t.split('\n')[0].trim())
ok('Six sections in order', titles.join('|') === 'Company and money|Address and email|Site|Plans and backups|Legal pages|Pilot club', titles.join('|'))
const count = async () => (await o.page.innerText('[data-testid=launch-count]')).trim()
const before = await count()
ok('Progress card says how many are done and the days to go', /^\d+ of \d+ done$/.test(before) && /days? to go|Launch day/.test(await o.page.innerText('[data-testid=launch-progress]')), before)
ok('Test mode payments show as a warning, not done', await o.page.getAttribute('[data-key=stripe-live]', 'data-done') === 'no')
ok('Pilot club live ticks itself', await o.page.getAttribute('[data-key=club-live]', 'data-done') === 'yes')
ok('No key or password on the page', !/sk_test_|sk_live_|whsec_|re_[A-Za-z0-9]{8}/.test(await o.page.content()))

// Tick a hand step.
await o.page.click('[data-key=company] [data-testid=launch-tick]'); await o.page.waitForTimeout(1200)
ok('Ticking a hand step marks it done', await o.page.getAttribute('[data-key=company]', 'data-done') === 'yes')
ok('Count goes up by one', Number((await count()).split(' ')[0]) === Number(before.split(' ')[0]) + 1, await count())
ok('Saved with who ticked it', sql(`select (done and done_by_name is not null) from launch_checklist where key = 'company'`) === 't')
await o.page.reload(); await o.page.waitForSelector('[data-testid=launch-checklist]')
ok('Still ticked after reload, with "Ticked by"', await o.page.getAttribute('[data-key=company]', 'data-done') === 'yes' && /Ticked by/.test(await o.page.innerText('[data-key=company]')))
await o.page.click('[data-key=company] [data-testid=launch-tick]'); await o.page.waitForTimeout(1200)
ok('Untick works', await o.page.getAttribute('[data-key=company]', 'data-done') === 'no' && sql(`select done from launch_checklist where key = 'company'`) === 'f')

// An Auto step says why it can't be ticked.
await o.page.click('[data-key=stripe-live] [data-testid=launch-tick]', { force: true }); await o.page.waitForTimeout(500)
ok('Tapping an Auto step says it ticks itself', /ticks itself/.test(await o.page.content()) && await o.page.getAttribute('[data-key=stripe-live]', 'data-done') === 'no')
const autoPost = await o.page.evaluate(async () => (await fetch('/api/platform/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'stripe-live', done: true }) })).status)
ok('The server refuses ticking an Auto step', autoPost === 400, String(autoPost))

// Phone: fits with no sideways scroll.
const p = await open(b, 'owner', { viewport: { width: 375, height: 667 } })
await p.page.context().addCookies([{ name: 'pc_view', value: 'admin', url: 'http://localhost:3000' }])
await visit(p.page, '/platform/launch')
const wide = await p.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
ok('Phone: no sideways scroll', !wide)
ok('Phone, Admin view: menu has Launch checklist', /Launch checklist/.test(await p.page.content()))

// Nobody else.
const d = await open(b, 'desk')
const v = await visit(d.page, '/platform/launch')
ok('Front desk: no checklist', !/launch-checklist/.test(v.html))
const res = await d.page.evaluate(async () => (await fetch('/api/platform/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'company', done: true }) })).status)
ok('Front desk: cannot tick', res === 403, String(res))
const c = await open(b, 'cara')
ok('Player: no checklist', !/launch-checklist/.test((await visit(c.page, '/platform/launch')).html))
ok('No page errors', o.errors.length === 0 && p.errors.length === 0, [...o.errors, ...p.errors].join(' | '))
sql(`delete from launch_checklist`)
await done(b)
