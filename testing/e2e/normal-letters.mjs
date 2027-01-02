// The app speaks in normal letters: no small capital labels on any main page, for a player, a manager or an investor,
// on a phone and a computer. (Capitals kept on purpose: initials, "LET'S PLAY", the blue PAY button, codes, and the slogan.)
// And Open play's "Who should join?" is one list, with the levels tucked away until they're wanted.
import { chromium, devices, open, visit, ok, done, pickDay } from './kit.mjs'
const C = 'auckland-takapuna', Q = t => `[data-testid=${t}]`, b = await chromium.launch()
const PAGES = {
  alice: ['/home', `/book?club=${C}`, '/mybookings', '/chat', '/find-a-game', '/wallet', '/gift', '/membership', '/lessons', '/players', '/record-match', '/tournaments', '/leagues', '/ladders', '/ball-boy', '/profile', `/c/${C}`],
  desk: ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin/team', '/admin/setup', '/admin/money', '/tournaments/new', '/leagues/new'],
  owner: ['/admin/today', '/admin/money', '/admin/report', '/admin/numbers', '/admin/suggestions', '/admin/setup', '/admin/team', '/admin/courts', '/admin/starter', '/admin?tab=reports', '/admin?tab=analytics'],
}
const caps = p => p.evaluate(() => {
  const out = [], w = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT)
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const e = n.parentElement; if (!e || !e.checkVisibility?.() || e.closest('script,style,[data-testid=play-opening]')) continue
    const cs = getComputedStyle(e), t = n.nodeValue.trim(); if (cs.fontFamily.includes('mono')) continue
    const shown = cs.textTransform === 'uppercase' ? t.toUpperCase() : t
    for (const word of shown.match(/\b[A-Z]{4,}\b/g) ?? []) { if (!e.closest('button')?.matches('[data-pay-button]') && !['BOOK', 'PLAY', 'CONNECT', 'XERO', 'IBAN', 'SWIFT'].includes(word)) { out.push(shown.slice(0, 40)); break } }
  }
  return [...new Set(out)]
})
await Promise.all(Object.entries(PAGES).map(async ([who, pages]) => {
  const s = await open(b, who, { viewport: { width: 1440, height: 900 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }), found = []
  for (const path of pages) { await visit(s.page, path); await s.page.waitForTimeout(250); const c = await caps(s.page); if (c.length) found.push(`${path}: ${c.join(' | ')}`); await s.page.setViewportSize({ width: 375, height: 667 }); await s.page.waitForTimeout(150); const m = (await caps(s.page)).filter(x => !c.includes(x)); if (m.length) found.push(`${path} (phone): ${m.join(' | ')}`); await s.page.setViewportSize({ width: 1440, height: 900 }) }
  ok(`${who}: normal letters on ${pages.length} pages, phone and computer`, found.length === 0, found.join('\n      '))
}))
for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 667 }]) {
  const c = await b.newContext({ viewport }), f = await c.newPage(), found = []
  for (const path of ['/', '/club', '/contact']) { await visit(f, path); await f.waitForTimeout(250); const x = await caps(f); if (x.length) found.push(`${path}: ${x.join(' | ')}`) }
  ok(`Before logging in: normal letters too, ${viewport.width} wide`, found.length === 0, found.join('\n      ')); await c.close()
}
const s = await open(b, 'alice', { ...devices['iPhone SE'], viewport: { width: 375, height: 667 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }), p = s.page, pic = async n => { if (process.env.PICS) { await p.setViewportSize({ width: 375, height: 1000 }); await p.locator(Q('level-range')).evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 170)); await p.waitForTimeout(700); console.log(`PIC|${n}|` + (await p.screenshot()).toString('base64')) } }
await visit(p, `/book?club=${C}`); await pickDay(p, 5); await p.locator(Q('length-dial')).nth(1).click(); await p.locator('button:has-text("10:00 am")').first().click(); await p.waitForTimeout(600)
if (!(await p.locator(Q('open-play-toggle')).count())) { await p.locator(Q('court-any')).click(); await p.locator(Q('open-play-toggle')).waitFor() }
await p.locator(Q('open-play-toggle')).click(); await p.locator(Q('level-range')).waitFor(); const box = p.locator(Q('level-range')), on = async t => (await p.locator(Q(`level-preset-${t}`)).getAttribute('aria-checked')) === 'true'
await box.getByText(/\d+ players?/).first().waitFor({ timeout: 10000 }).catch(() => {})
ok('Who should join? is four choices, each saying how many players it reaches', await box.getByRole('radio').count() === 4 && await box.getByText(/^\d+ players?$/).count() === 3, (await box.innerText()).replace(/\n/g, ' ')); await pic('level-1.png')
ok('…with the levels tucked away', await p.locator(Q('level-pick')).count() === 0)
await p.locator(Q('level-preset-wider')).click(); ok('A tap picks one', await on('wider') && !(await on('similar')))
await p.locator(Q('level-preset-levels')).click(); const cover = async () => (await p.locator('[data-testid^=level-band-]').evaluateAll(e => e.map(x => x.dataset.cover))).join()
ok('Pick the levels opens the five, set to what was already picked', await on('levels') && !(await on('wider')) && (await cover()) === 'none,full,full,full,none', await cover())
await p.locator(Q('level-band-advanced')).click(); ok('…a tap takes one off, and the count follows', (await cover()) === 'none,full,full,none,none' && await p.locator(Q('level-preset-levels')).getByText(/\d+ players?/).waitFor({ timeout: 8000 }).then(() => true).catch(() => false), await cover()); await pic('level-2.png')
await p.locator(Q('level-fine')).click(); ok('…and an exact range is one more tap', await p.locator('[aria-label="Lowest level"]').count() === 1); await pic('level-3.png')
ok('…nothing runs off an iPhone SE', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await p.locator('[data-testid^=level-band-] span').evaluateAll(e => e.every(x => x.scrollWidth <= x.clientWidth + 1)))
await p.locator(Q('level-preset-any')).click(); ok('Any level puts them away again', await on('any') && await p.locator(Q('level-pick')).count() === 0)
ok('No page errors', s.errors.length === 0, s.errors.join())
await done(b)
