// Every page you can land on has a way back, on a phone and a computer: the phone's top Back, a "‹ Back" link, or (on a
// computer) the side menu. Menu-tab pages and the front page are where Back leads, so they don't need one. And Back
// goes to the page you came from inside the app, not always Home.
import { chromium, devices, open, visit, ok, done, BASE, PEOPLE } from './kit.mjs'
const TABS = new Set(['/', '/home', '/book', '/mybookings', '/find-a-game', '/admin/money', '/admin/team', '/admin/suggestions', '/admin/setup'])
const PAGES = {
  anon: ['/auth/login', '/auth/signup', '/auth/forgot-password', '/club', '/club/login', '/c/auckland-takapuna', '/c/auckland-takapuna/poster', '/c/auckland-takapuna/desk-sheet', '/terms', '/privacy', '/unsubscribe', '/texts', '/join/nope', '/club/join/nope', '/no-such-page'],
  alice: ['/membership', '/lessons', '/gift', '/gift/redeem', '/players', '/players/' + PEOPLE.ben.id, '/record-match', '/tournaments', '/ladders'],
  owner: ['/admin/today', '/admin?tab=board', '/admin/report', '/admin/starter', '/admin/fees', '/players/import', '/platform'],
}
const b = await chromium.launch()
for (const [who, paths] of Object.entries(PAGES)) for (const [dev, opts] of [['phone', { ...devices['iPhone 13'] }], ['computer', { viewport: { width: 1440, height: 900 } }]]) {
  let page
  if (who === 'anon') page = await (await b.newContext(opts)).newPage()
  else ({ page } = await open(b, who, opts))
  for (const path of paths) {
    try { await (who === 'anon' ? page.goto(BASE + path) : visit(page, path)) } catch { }
    await page.waitForTimeout(500)
    const r = await page.evaluate(() => {
      const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
      return {
        url: location.pathname,
        back: [...document.querySelectorAll('[data-testid=top-back], [data-testid=page-back]')].some(vis) || [...document.querySelectorAll('a,button')].filter(vis).some(e => /^(‹|←)|\bback\b/i.test((e.innerText || e.getAttribute('aria-label') || '').trim())),
        side: [...document.querySelectorAll('aside a')].some(vis),
      }
    })
    ok(`${dev} ${who} ${path}: a way back`, TABS.has(r.url) || r.back || (dev === 'computer' && r.side), JSON.stringify(r))
  }
}
// Back goes to the page you came from (phone, the installed app has no browser Back).
const { page: p } = await open(b, 'alice', { ...devices['iPhone 13'] })
await visit(p, '/home'); await visit(p, '/players'); await p.locator('a[href^="/players/a0"]').first().click(); await p.waitForURL(/\/players\/a0/)
await p.click('[data-testid=top-back]'); await p.waitForURL(u => u.pathname === '/players', { timeout: 8000 }).catch(() => {})
ok('Phone Back from a player goes back to Players, not Home', new URL(p.url()).pathname === '/players', p.url())
// Opened straight from a link (nothing to go back to): Back goes Home.
const fresh = await (await b.newContext({ ...devices['iPhone 13'] })).newPage()
await fresh.goto(BASE + '/c/auckland-takapuna'); await fresh.click('[data-testid=page-back]'); await fresh.waitForTimeout(1500)
ok('Opened from a link: Back goes to the start, not out of the app', new URL(fresh.url()).origin === new URL(BASE).origin && !fresh.url().includes('/c/auckland-takapuna'), fresh.url())
// An open panel (notifications) closes on the phone's Back first; the next Back leaves the page.
{
  const { page: q } = await open(b, 'alice', { ...devices['Pixel 7'] })
  await visit(q, '/home'); await q.locator('a[href="/book"]').first().click(); await q.waitForURL(/\/book/)
  await q.locator('button[aria-label*="otification" i]').first().tap(); await q.locator('[data-testid=notif-panel]').waitFor()
  await q.goBack(); await q.waitForTimeout(800)
  ok('Back with notifications open: the panel closes, you stay on the page', new URL(q.url()).pathname === '/book' && await q.locator('[data-testid=notif-panel]').count() === 0, q.url())
  await q.goBack(); await q.waitForTimeout(1200)
  ok('…and the next Back goes to the page before', new URL(q.url()).pathname === '/home', q.url())
  const before = await q.evaluate(() => history.length)
  await q.locator('button[aria-label*="otification" i]').first().tap(); await q.locator('[data-testid=notif-panel]').waitFor()
  await q.locator('button[aria-label*="otification" i]').first().tap(); await q.waitForTimeout(800)
  const after = await q.evaluate(() => [history.length, !!history.state?.ptPanel])
  ok('Closing it with a tap leaves Back working as normal (no extra step left behind)', await q.locator('[data-testid=notif-panel]').count() === 0 && !after[1], JSON.stringify({ before, after }))
}
await done(b)
