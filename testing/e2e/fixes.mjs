// Small fixes: the club page's opening hours stay on one line on a phone; with the sidebar, Ball Boy is in it and no
// round button floats over the page (it used to cover Today's Graph switch); pages without a sidebar keep the button.
import { chromium, devices, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
const v = await open(b, null, devices['iPhone 13'])
await visit(v.page, '/c/auckland-takapuna')
const t = v.page.locator('[data-testid=club-link-hours] div').nth(1)
const lines = await t.evaluate(el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight || '20')))
ok('Club page (phone): opening hours on one line', lines <= 1 && /\d(am|pm)–\d/.test(await t.textContent()), `${lines} lines, "${await t.textContent()}"`)
const o = await open(b, 'owner')
await visit(o.page, '/admin/today?venue=auckland-takapuna')
ok('Today (PC): Ball Boy is in the sidebar', await o.page.isVisible('[data-testid=sidebar-ball-boy]'))
ok('Today (PC): no chat button floating over the page', !(await o.page.isVisible('.support-chat-float')))
const g = await o.page.locator('[data-testid=court-revenue-graph]').count()
ok('Today (PC): Graph switch is there to click', g === 1)
ok('Sidebar: the PADELTECH logo is not cut off', await o.page.evaluate(() => { const a = document.querySelector('aside a'); return !!a && a.scrollWidth <= a.clientWidth + 1 }))
if (g) { await o.page.click('[data-testid=court-revenue-graph]'); ok('Today (PC): Graph switch works', (await o.page.getAttribute('[data-testid=court-revenue-graph]', 'aria-pressed')) === 'true') }
const s = await open(b, null)
await visit(s.page, '/c/auckland-takapuna')
ok('Club page (PC, no sidebar): chat button still there', await s.page.isVisible('.support-chat-float'))
// Phone: the bottom tab bar sits at the very bottom, at the end of a long page and after typing (keyboard closing).
const ph = await open(b, 'owner', devices['iPhone 13'])
const atBottom = () => ph.page.evaluate(() => { const r = document.querySelector('[data-testid=tab-bar]').getBoundingClientRect(); return Math.abs(r.bottom - window.innerHeight) <= 1 })
await visit(ph.page, '/admin?tab=analytics'); await ph.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await ph.page.waitForTimeout(400)
ok('Phone: tab bar at the bottom at the end of Analytics', await atBottom())
await visit(ph.page, '/players?venue=auckland-takapuna')
const box = ph.page.locator('input').first(); await box.click(); await box.fill('Ben'); await box.blur(); await ph.page.waitForTimeout(400)
ok('Phone: tab bar back at the bottom after typing', await atBottom())
await done(b)
