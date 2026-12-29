// Nothing jumps between pages: on a computer (with a real scrollbar showing, as on Windows) and on a phone, every page
// puts its title in the same place, the page is the same width whether it scrolls or not, the left menu doesn't move,
// and the club pages have one menu (the old second menu inside the dashboard pushed its pages sideways).
import { chromium, open, ok, done, BASE } from './kit.mjs'
const ROLES = {
  owner: ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin?tab=analytics', '/admin?tab=reports', '/admin?tab=courts', '/admin?tab=xero', '/admin/report', '/admin/suggestions', '/admin/team', '/admin/setup', '/players', '/tournaments', '/ladders'],
  desk: ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/players', '/tournaments', '/ladders'],
  alice: ['/home', '/book', '/mybookings', '/find-a-game', '/membership', '/players', '/record-match', '/tournaments', '/ladders'],
}
const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
const look = p => p.evaluate(() => {
  // Pages with the big blue header (PageHero): the header box starts where other pages' titles start; the title sits inside it.
  const h = [...document.querySelectorAll('main [data-testid=page-hero], main [data-testid=play-hero], main [data-testid=plan-hero]')].find(x => x.offsetParent) ?? [...document.querySelectorAll('main h1')].find(x => x.offsetParent)
  const r = h?.getBoundingClientRect(), m = document.querySelector('main')?.getBoundingClientRect()
  const menu = [...document.querySelectorAll('aside.fixed a')].filter(a => a.offsetParent).map(a => `${a.getAttribute('href')}@${Math.round(a.getBoundingClientRect().top)}`).join(' ')
  return { title: r ? `${Math.round(r.left)},${Math.round(r.top)}` : 'none', width: Math.round(m?.width ?? 0), menu, inPageMenu: [...document.querySelectorAll('main button')].some(x => x.offsetParent && /^(Board|Bookings|Analytics|Reports|Courts|Xero)$/.test(x.innerText.trim()) && x.closest('.hidden.md\\:flex')) }
})
for (const [who, pages] of Object.entries(ROLES)) {
  for (const [w, h, label] of [[1280, 800, 'computer'], [390, 844, 'phone']]) {
    const s = await open(b, who, { viewport: { width: w, height: h } }); const p = s.page
    const seen = []
    for (const path of pages) { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(300); seen.push({ path, ...(await look(p)) }) }
    const first = seen[0]
    const off = seen.filter(x => x.title !== first.title)
    ok(`${who} on a ${label}: every page title in the same place (${first.title})`, off.length === 0, off.map(x => `${x.path} ${x.title}`).join(', '))
    const wide = seen.filter(x => x.width !== first.width)
    ok(`${who} on a ${label}: the page is the same width on every page`, wide.length === 0, wide.map(x => `${x.path} ${x.width}`).join(', '))
    if (label === 'computer') {
      const moved = seen.filter(x => x.menu !== first.menu)
      ok(`${who} on a ${label}: the left menu doesn't move`, moved.length === 0, moved.map(x => x.path).join(', '))
      ok(`${who} on a ${label}: one menu (none inside the page)`, seen.every(x => !x.inPageMenu))
    }
    await s.ctx.close()
  }
}
// The club pages' menu has every dashboard tab, so nothing needs a second menu: Owner mode the money ones,
// Manager mode the daily ones.
const o = await open(b, 'owner', { viewport: { width: 1280, height: 800 } })
await o.page.goto(BASE + '/admin/money', { waitUntil: 'networkidle' })
const hrefs = await o.page.locator('aside a').evaluateAll(a => a.map(x => x.getAttribute('href')))
const dk = await open(b, 'desk', { viewport: { width: 1280, height: 800 } })
await dk.page.goto(BASE + '/admin/today', { waitUntil: 'networkidle' })
const deskHrefs = await dk.page.locator('aside a').evaluateAll(a => a.map(x => x.getAttribute('href')))
ok('Owner menu: Money and Xero; Manager menu: Board and Bookings', hrefs.includes('/admin/money') && hrefs.includes('/admin?tab=xero') && ['board', 'bookings'].every(t => deskHrefs.includes(`/admin?tab=${t}`)))
await dk.page.click('aside a[href="/admin?tab=bookings"]'); await dk.page.waitForTimeout(800)
ok('Clicking a tab in the menu opens it, and marks it as the page you are on', /tab=bookings/.test(dk.page.url()) && (await dk.page.locator('aside a[href="/admin?tab=bookings"]').getAttribute('aria-current')) === 'page')
await done(b)
