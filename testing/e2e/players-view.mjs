// The club's own player list (filters, Message your players) belongs to Manager and Owner view only. An owner who
// switches to Player view sees the same plain Players list as every player. On a small phone a player row isn't squeezed.
import { chromium, open, visit, ok, done, BASE } from './kit.mjs'
const b = await chromium.launch()
const dev = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
const o = await open(b, 'owner', dev); const p = o.page
const host = new URL(BASE).hostname
await p.context().addCookies([{ name: 'pc_view', value: 'player', domain: host, path: '/' }])
await visit(p, '/players'); await p.waitForTimeout(500)
ok('Owner in Player view: no club list and no club messaging', await p.locator('[data-testid=club-players]').count() === 0 && await p.locator('[data-testid=announce-open], [data-testid=message-one]').count() === 0)
await p.context().addCookies([{ name: 'pc_view', value: 'owner', domain: host, path: '/' }])
await visit(p, '/players'); await p.waitForTimeout(500)
ok('Owner in Owner view: the club list is back', await p.locator('[data-testid=club-players]').count() === 1)
const rows = await p.evaluate(() => [...document.querySelectorAll('[data-testid=player-row]')].slice(0, 8).map(r => {
  const btn = r.querySelector('[data-testid=message-one]'); const info = [...r.querySelectorAll('a span')].map(e => e.getBoundingClientRect().right)
  return { h: Math.round(r.getBoundingClientRect().height), clash: btn ? Math.max(...info) > btn.getBoundingClientRect().left + 1 : false }
}))
ok('Small phone: nothing in a player row runs under the Message button, and rows stay compact', rows.length > 0 && rows.every(x => !x.clash && x.h <= 110), JSON.stringify(rows))
ok('No page errors', o.errors.length === 0, o.errors.join(' | '))
await done(b)
