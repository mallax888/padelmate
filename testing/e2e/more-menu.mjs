// On a phone, the More menu never traps you: the bottom bar stays visible and tappable while it's open, tapping the
// tab you came from (or More again) closes it, and Back closes it too.
import { chromium, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
const a = await open(b, 'alice', { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }); const p = a.page
const menu = () => p.locator('[data-testid=more-menu]').count()
const onTop = sel => p.evaluate(s => { const el = document.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && el.contains(hit) }, sel)
await visit(p, '/mybookings')
await p.locator('[data-testid=tab-more]').click(); await p.waitForTimeout(300)
ok('More opens the menu', await menu() === 1)
ok('…and the Bookings tab is still showing and tappable', await onTop('[data-testid=tab-bar] a[href="/mybookings"]'))
const menuBottom = await p.evaluate(() => document.querySelector('[data-testid=more-menu]').getBoundingClientRect().bottom)
const barTop = await p.evaluate(() => document.querySelector('[data-testid=tab-bar]').getBoundingClientRect().top)
ok('…the menu stops above the bottom bar', menuBottom <= barTop + 1, `${menuBottom} / ${barTop}`)
await p.locator('[data-testid=tab-bar] a[href="/mybookings"]').click(); await p.waitForTimeout(400)
ok('Tapping Bookings closes the menu, back on My bookings', await menu() === 0 && new URL(p.url()).pathname === '/mybookings')
await p.locator('[data-testid=tab-more]').click(); await p.waitForTimeout(300)
await p.locator('[data-testid=tab-more]').click(); await p.waitForTimeout(300)
ok('Tapping More again closes it', await menu() === 0)
await p.locator('[data-testid=tab-more]').click(); await p.waitForTimeout(300)
await p.goBack(); await p.waitForTimeout(400)
ok('Back closes it and stays on My bookings', await menu() === 0 && new URL(p.url()).pathname === '/mybookings')
await p.locator('[data-testid=tab-more]').click(); await p.waitForTimeout(300)
await p.locator('[data-testid=tab-bar] a[href="/home"]').click(); await p.waitForURL(u => u.pathname === '/home'); await p.waitForTimeout(300)
ok('Tapping Home from the menu goes Home with the menu closed', await menu() === 0)
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))
// The tiles: what isn't already a tab, all on one iPhone SE screen, each with an icon and words that fit
const items = q => q.locator('[data-testid=more-item]').evaluateAll(e => e.map(x => ({ href: x.getAttribute('href'), icon: !!x.querySelector('svg'), h: x.getBoundingClientRect().height, cut: [...x.querySelectorAll('span')].some(y => y.scrollWidth > y.clientWidth + 1 || y.getBoundingClientRect().right > x.getBoundingClientRect().right + 0.5) })))
const tabs = q => q.locator('[data-testid=tab-bar] a').evaluateAll(e => e.map(x => x.getAttribute('href')))
for (const [who, from, want] of [['alice', '/home', ['/tournaments', '/leagues', '/ladders', '/record-match', '/players', '/lessons', '/membership', '/gift']], ['owner', '/admin/money', ['/admin/numbers', '/admin/starter', '/admin?tab=xero']], ['desk', '/admin/today', ['/tournaments', '/leagues', '/ladders', '/admin/setup', '/admin/team', '/admin/starter', '/admin/suggestions']]]) {
  const x = await open(b, who, { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }), q = x.page
  await visit(q, from); await q.locator('[data-testid=tab-more]').click(); await q.waitForTimeout(400)
  const got = await items(q), bar = await tabs(q), hrefs = got.map(i => i.href)
  ok(`${who}: More has everything that isn't a tab`, want.every(h => hrefs.includes(h) || bar.includes(h)), hrefs.join(' '))
  ok(`${who}: …nothing already in the bar, nothing twice`, hrefs.every(h => !bar.includes(h)) && new Set(hrefs).size === hrefs.length, hrefs.join(' '))
  ok(`${who}: …each with an icon, big enough to tap, no words cut off`, got.every(i => i.icon && i.h >= 44 && !i.cut), JSON.stringify(got.filter(i => !i.icon || i.h < 44 || i.cut)))
  ok(`${who}: …and Sign out is on the screen without scrolling`, await q.evaluate(() => { const m = document.querySelector('[data-testid=more-menu]'); return m.scrollHeight <= m.clientHeight + 1 && /Sign out/.test(m.innerText) }), await q.evaluate(() => { const m = document.querySelector('[data-testid=more-menu]'); return `${m.scrollHeight} / ${m.clientHeight}` }))
  if (who === 'alice') { await q.locator('[data-testid=more-item][href="/leagues"]').click(); await q.waitForURL(u => u.pathname === '/leagues', { timeout: 10000 }).catch(() => {}); ok('A tile opens its page and closes the menu', new URL(q.url()).pathname === '/leagues' && await q.locator('[data-testid=more-menu]').count() === 0) }
  ok(`${who}: no page errors`, x.errors.length === 0, x.errors.join(' | '))
}
await done(b)
