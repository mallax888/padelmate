// Back keeps your place: the group, the search, the opened player, the Board's view and the list you were on are as you
// left them, and opening a page afresh still starts at the beginning. After a game with nobody else in it, the chat
// doesn't offer to "Ask the group".
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim().split('\n').filter(x => x !== 'SET')[0]
const clear = () => sql(`set session_replication_role = replica; delete from public.bookings where notes = 'keep-place'`)
const b = await chromium.launch(), V = 'auckland-takapuna'
const back = p => p.locator('[data-testid=top-back]:visible, [data-testid=page-back]:visible').first().click()
try {
  clear(); const alone = sql(`set session_replication_role = replica; insert into public.bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method, notes)
    select '${PEOPLE.alice.id}', c.id, (now() at time zone 'Pacific/Auckland')::date - 1, '10:00', '11:00', 60, 40, 'confirmed', 'card', 'keep-place' from public.courts c where c.venue_slug = '${V}' order by c.name limit 1 returning id`)
  await Promise.all([['phone', { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }], ['computer', { viewport: { width: 1440, height: 900 } }]].map(async ([at, view]) => {
    const o = await open(b, 'owner', view), p = o.page; await o.ctx.addCookies([{ name: 'pc_view', value: 'admin', url: BASE }])
    // The club's players: a group, a search and a player opened, then their full history and back.
    await visit(p, `/players?venue=${V}`)
    const segs = p.locator('[data-testid^=seg-]:visible'); await segs.first().waitFor(); const seg = await segs.nth(1).getAttribute('data-testid'); await segs.nth(1).click()
    const row = p.locator('[data-testid=player-row]:visible').first(); await row.waitFor(); const who = (await row.innerText()).match(/[A-Z][a-z]+/)[0]
    await p.fill('[data-testid=player-search]', who); await p.locator('[data-testid=player-row]:visible').first().click()
    const full = p.locator('a:visible', { hasText: 'Full history' }).first(); await full.click(); await p.waitForURL(/\/players\/[0-9a-f-]{36}/); await p.waitForTimeout(400); await back(p); await p.waitForURL(/\/players\?/); await p.waitForTimeout(900)
    ok(`${at}: Players: back to the same group, search and player`, await p.locator(`[data-testid=${seg}]:visible`).first().getAttribute('aria-selected') === 'true' && await p.inputValue('[data-testid=player-search]') === who && await full.isVisible().catch(() => false), `${seg} ${who}`)
    await visit(p, '/admin/today'); await visit(p, `/players?venue=${V}`); await p.waitForTimeout(400)
    ok(`${at}: opened afresh, Players starts at the beginning`, await p.inputValue('[data-testid=player-search]') === '' && !await full.isVisible().catch(() => false))
    // The Board in week view, and the Bookings list on Past.
    await visit(p, `/admin?tab=board&venue=${V}`); const week = p.getByRole('button', { name: /^week$/i }).locator('visible=true').first(); await week.click(); await p.waitForTimeout(300)
    const away = async () => { // to another page by the menu, and Back
      const here = new URL(p.url()).pathname, i = await p.locator('a[href^="/"]:visible').evaluateAll((l, h) => l.findIndex(a => !a.closest('main') && new URL(a.href).pathname !== h), here)
      await p.locator('a[href^="/"]:visible').nth(i).click(); await p.waitForFunction(h => location.pathname !== h, here); await p.waitForTimeout(500); await p.goBack(); await p.waitForFunction(h => location.pathname === h, here); await p.waitForTimeout(900)
    }
    await away()
    ok(`${at}: Board: back to the week you were on`, await week.getAttribute('aria-pressed') === 'true')
    await visit(p, `/admin?tab=bookings&venue=${V}`); const past = p.locator('[data-testid=bookings-view-past]:visible').first(); await past.click(); await p.waitForTimeout(300)
    await away()
    ok(`${at}: Bookings: back to Past`, await past.getAttribute('aria-checked') === 'true')
    ok(`${at}: no errors for the owner`, o.errors.length === 0, o.errors.join(' | ')); await o.ctx.close()
    // A player: the ranking searched, and My bookings on Past.
    const a = await open(b, 'alice', view), q = a.page
    await visit(q, '/players'); const find = q.locator('[data-testid=players-list] input').first(); await find.fill('Ben'); await q.locator('[data-testid=rank-games]').click(); await q.locator('[data-testid=player-row]').first().click()
    await q.waitForURL(/\/players\/[0-9a-f-]{36}/); await q.waitForTimeout(400); await back(q); await q.waitForURL(/\/players$/); await q.waitForTimeout(900)
    ok(`${at}: Player rankings: back to the same search`, await find.inputValue() === 'Ben' && await q.locator('[data-testid=rank-games]').getAttribute('aria-selected') === 'true')
    await visit(q, '/mybookings'); const old = q.locator('[data-testid=mine-tabs] button', { hasText: 'Past' }); await old.click()
    await q.locator('a[href^="/home"]:visible').first().click(); await q.waitForURL(/\/home/); await q.waitForTimeout(400); await q.goBack(); await q.waitForURL(/\/mybookings/); await q.waitForTimeout(900)
    ok(`${at}: My bookings: back to Past`, await old.getAttribute('aria-pressed') === 'true')
    await visit(q, `/chat/${alone}`); await q.locator('[data-testid=chat-head]').first().waitFor(); await q.waitForTimeout(500)
    ok(`${at}: a finished game with only you in it: no "Ask the group"`, await q.locator('[data-testid=chat-rematch-ask]').count() === 0)
    ok(`${at}: no errors for the player`, a.errors.length === 0, a.errors.join(' | ')); await a.ctx.close()
  }))
} finally { clear() }
await done(b)
