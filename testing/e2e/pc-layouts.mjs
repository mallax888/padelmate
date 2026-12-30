// A computer gets a computer's layout: these pages used to be the phone's narrow column in the middle of a wide screen.
// Each now fills the page (1100) with things side by side, and a phone still gets one column with nothing off the side.
import { execFileSync } from 'node:child_process'
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), CLUB = 'auckland-takapuna'
const b = await chromium.launch(), PC = { viewport: { width: 1440, height: 900 } }, SE = { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }
const post = (page, url, body) => page.evaluate(async ([u, x]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [url, body])
const [a, d, o, as, ds, os] = await Promise.all([open(b, 'alice', PC), open(b, 'desk', PC), open(b, 'owner', PC), open(b, 'alice', SE), open(b, 'desk', SE), open(b, 'owner', SE)])
const court = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1`), day = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
await visit(a.page, '/ball-boy'); await visit(o.page, '/tournaments')
const told = await post(a.page, '/api/ball-boy', { kind: 'fix', what: 'lights', body: 'Flickering over the net', venueSlug: CLUB, courtId: court, urgent: false })
const t = (await post(o.page, '/api/tournaments', { name: 'Wide Cup', format: 'americano', venueSlug: CLUB, date: day, courtIds: ['tak-1'], pointsToWin: 24, totalRounds: 2, settings: { live: true }, playerIds: [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id], guestNames: ['Dan Kay'] })).j.id
await post(o.page, '/api/tournaments/generate', { tournamentId: t })
ok('Test data made', !!told.j.id && !!t, JSON.stringify([told, t]))
const measure = page => page.evaluate(() => {
  const vis = e => { const r = e.getBoundingClientRect(); return e.offsetParent && r.width > 40 && r.height > 14 }, wrap = document.querySelector('main > div'), all = [...wrap.querySelectorAll('*')].filter(vis).map(e => e.getBoundingClientRect()), box = wrap.getBoundingClientRect()
  return { used: Math.round(Math.max(...all.map(r => r.right)) - box.left), sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }
})
const beside = (page, x, y) => page.evaluate(([x, y]) => { const p = document.querySelector(x)?.getBoundingClientRect(), q = document.querySelector(y)?.getBoundingClientRect(); return p && q ? (q.left >= p.right ? 'beside' : q.top >= p.bottom - 1 ? 'under' : 'overlap') : 'missing' }, [x, y])
for (const [name, path, pc, ph, x, y] of [
  ['Ball Boy, What’s up', '/ball-boy', a, as, '[data-testid=bb-tile-player]', '[data-testid=bb-yours]'],
  ['Ball Boy, tell us', '/ball-boy/new?kind=fix', a, as, '[data-testid=bb-court]', '[data-testid=bb-text]'],
  ['Ball Boy, status', `/ball-boy/${told.j.id}`, a, as, '[data-testid=bb-big]', '[data-testid=bb-steps]'],
  ['Find me a game', '/find-a-game/me', a, as, '[data-testid=fmg-grid]', '[data-testid=fmg-clubs]'],
  ['Players', '/players', a, as, '[data-testid=player-row]:nth-child(1)', '[data-testid=player-row]:nth-child(2)'],
  ['Live leaderboard', `/tournaments/${t}/live`, a, as, '[data-testid=live-rows]', '[data-testid=live-courts]'],
  ['Launch checklist', '/platform/launch', o, os, '[data-testid=launch-section]:nth-of-type(1)', '[data-testid=launch-section]:last-of-type'],
  ['Ball Boy, the club’s list', '/admin/ball-boy', d, ds],
]) {
  await visit(pc.page, path); await pc.page.waitForTimeout(700); const w = await measure(pc.page)
  ok(`Computer, ${name}: fills the page`, w.used >= 1090 && w.used <= 1101 && !w.sideways, JSON.stringify(w))
  if (x) { const s = await beside(pc.page, x, y); ok(`…with things side by side`, s === 'beside', s) }
  await visit(ph.page, path); await ph.page.waitForTimeout(500); const m = await measure(ph.page), s = x && !path.includes('/live') ? await beside(ph.page, x, y) : 'under'
  ok(`Phone, ${name}: one column, nothing off the side`, s === 'under' && !m.sideways, `${s} ${JSON.stringify(m)}`)
}
// The live leaderboard's tabs are the phone's; a computer shows all three parts at once.
await visit(as.page, `/tournaments/${t}/live`); await as.page.locator('[data-testid=tab-courts]').click()
ok('Phone, live: tabs show one part at a time', await as.page.locator('[data-testid=live-courts]').isVisible() && !(await as.page.locator('[data-testid=live-rows]').isVisible()))
await visit(a.page, `/tournaments/${t}/live`); await a.page.waitForTimeout(600)
ok('Computer, live: no tabs, board and courts and rounds together', !(await a.page.locator('[data-testid=tab-courts]').isVisible()) && await a.page.locator('[data-testid=live-rows]').isVisible() && await a.page.locator('[data-testid=live-courts]').isVisible() && await a.page.locator('[data-testid=live-rounds]').isVisible())
for (const [name, s, path, sel] of [['Money’s Today, Week, Month', d, '/admin/money', '[data-testid=money-periods]'], ['Invite to a game', a, `/players/${PEOPLE.ben.id}`, '[data-testid=invite-to-game]']]) {
  await visit(s.page, path); const w = (await s.page.locator(sel).boundingBox()).width
  ok(`Computer, ${name}: not stretched across the page`, w < 460, String(Math.round(w)))
}
ok('No page errors', [a, d, o, as, ds, os].every(s => s.errors.length === 0), [a, d, o, as, ds, os].flatMap(s => s.errors).join(' | '))
await done(b)
