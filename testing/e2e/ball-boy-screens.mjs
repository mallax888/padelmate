// Ball Boy by hand on an iPhone SE: the button, the six tiles, telling the club with a photo, the club's list, and the answer.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', { alice, ben, cara } = PEOPLE, wipe = () => sql(`delete from ball_boy_jobs; delete from notifications where type like 'ball_boy%'`)
const PHONE = { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }
const b = await chromium.launch(), T = x => `[data-testid=${x}]`
const pic = async (p, n, full = false) => { if (process.env.PICS) { await p.waitForTimeout(500); console.log(`PIC|${n}|` + (await p.screenshot({ fullPage: full })).toString('base64')) } }
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
wipe()
try {
  const [A, D, O] = await Promise.all([open(b, 'alice', PHONE), open(b, 'desk', PHONE), open(b, 'owner', PHONE)]), a = A.page, d = D.page, o = O.page
  // ── His tab: same place for everyone, all six fit, nothing floats over the page ──
  const bar = p => p.locator('[data-testid=tab-bar] a, [data-testid=tab-bar] button').evaluateAll(e => e.map(x => ({ t: x.textContent.trim(), w: x.getBoundingClientRect().width, cut: [...x.querySelectorAll('span')].some(s => s.getBoundingClientRect().right > x.getBoundingClientRect().right + 1 || s.getBoundingClientRect().left < x.getBoundingClientRect().left - 1), out: x.getBoundingClientRect().right > innerWidth })))
  for (const [who, p, path] of [['player', a, '/home'], ['manager', d, '/admin/today'], ['investor', o, '/admin/money']]) {
    await visit(p, path); const t = await bar(p)
    ok(`${who}: Ball Boy’s tab is next to More, wide enough to tap, no words cut off`, t.at(-2).t === 'Ball Boy' && t.at(-1).t === 'More' && t.every(x => x.w >= 44 && !x.cut && !x.out), JSON.stringify(t)); await pic(p, `tab-${who}`)
    await p.setViewportSize({ width: 320, height: 568 }); const n = await bar(p); ok(`${who}: …even on the smallest phone`, n.every(x => !x.cut && !x.out), JSON.stringify(n)); await p.setViewportSize({ width: 375, height: 667 })
  }
  ok('His face is big enough to see', await a.locator('[data-testid=tab-bar] img[data-mood]').evaluate(i => i.getBoundingClientRect().width) >= 27)
  ok('Nothing floats over the page', await a.locator('[data-testid=ball-boy-button]').count() === 0)
  await visit(a, '/home'); await a.locator('[data-testid=tab-bar] a[href="/ball-boy"]').click(); await a.waitForURL('**/ball-boy')
  const now = p => p.locator('[data-testid=tab-bar] [aria-current=page]').allTextContents()
  ok('His tab lights up, and only his', (await now(a)).join() === 'Ball Boy', (await now(a)).join()); ok('…with no Back button, like the other tabs', await a.locator(T('top-back')).count() === 0)

  // ── What's up? ──
  await a.locator(T('bb-title')).waitFor(); ok('Six tiles, all on the screen without scrolling', await a.evaluate(() => [...document.querySelectorAll('[data-testid^=bb-tile-]')].filter(e => e.getBoundingClientRect().bottom <= innerHeight - 60).length) === 6 && await fits(a))
  ok('…every picture loads', await a.waitForFunction(() => (x => x.length >= 7 && x.every(i => i.complete && i.naturalWidth > 0))([...document.images].filter(i => i.src.includes('/ball-boy/'))), null, { timeout: 8000 }).then(() => true, () => false)); await pic(a, 'whats-up')
  await a.click(T('bb-tile-fix')); await a.locator(T('bb-tell')).waitFor()
  await a.click(T('bb-send'), { force: true }); ok('Send too early: it says what’s missing', /Pick where it is/.test(await a.textContent('body')))
  await a.locator(T('bb-court')).nth(1).click(); await a.click(T('bb-what-net')); ok('…still needs to know if people can play', (await a.getAttribute(T('bb-send'), 'data-why')) === 'Say if people can still play'); await a.click(T('bb-play-yes'))
  await a.fill(T('bb-text'), 'It’s come loose on the left side.')
  // A real picture, bigger than allowed until it's made small on the phone.
  const big = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2200; const g = c.getContext('2d'); const s = g.createLinearGradient(0, 0, 3000, 2200); s.addColorStop(0, '#4a7fd0'); s.addColorStop(1, '#23457f'); g.fillStyle = s; g.fillRect(0, 0, 3000, 2200); g.strokeStyle = '#e8f0ff'; g.lineWidth = 16; for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(i * 120, 700 + i * 14); g.lineTo(i * 120, 1700); g.stroke(); g.beginPath(); g.moveTo(0, 700 + i * 40); g.lineTo(3000, 1060 + i * 26); g.stroke() } g.lineWidth = 60; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(0, 690); g.lineTo(3000, 1050); g.stroke(); return c.toDataURL('image/png').split(',')[1] })
  await a.setInputFiles(T('bb-photo-input'), { name: 'net.png', mimeType: 'image/png', buffer: Buffer.from(big, 'base64') }); await a.locator(T('bb-photo')).waitFor(); ok('A photo is added', true); ok('…nothing runs off the side', await fits(a)); await pic(a, 'tell', true)
  await a.click(T('bb-send')); await a.waitForURL(u => /\/ball-boy\/[0-9a-f-]{36}$/.test(u.pathname)); await a.locator(T('bb-job')).waitFor()
  ok('Sent, with its own page', /Sent/.test(await a.textContent(T('bb-big')))); const id = new URL(a.url()).pathname.split('/').pop()
  await a.locator(T('bb-note-photo')).waitFor(); ok('…and her photo is on it', await a.locator(T('bb-note-photo')).evaluate(async i => { await i.decode(); return i.naturalWidth === 1280 }))
  ok('…saved small', Number(sql('select max(length(jpeg)) from ball_boy_photos')) < 700000)

  // Two more people about the same net, and a few other things on the list.
  sql(`insert into ball_boy_tells (job_id, user_id) values ('${id}', '${ben.id}'), ('${id}', '${cara.id}');
    with j as (insert into ball_boy_jobs (venue_slug, kind, what, title, created_at) values ('${C}', 'lost', 'lost', 'Lost: blue bottle', now() - interval '3 hours') returning id), t as (insert into ball_boy_tells select id, '${cara.id}' from j) insert into ball_boy_notes (job_id, user_id, body) select id, '${cara.id}', 'blue bottle, on Court 1' from j;
    with j as (insert into ball_boy_jobs (venue_slug, kind, title, created_at) values ('${C}', 'idea', 'Music on Friday nights', now() - interval '1 day') returning id), t as (insert into ball_boy_tells select id, '${ben.id}' from j) insert into ball_boy_notes (job_id, user_id, body) select id, '${ben.id}', 'Music on Friday nights' from j;
    with j as (insert into ball_boy_jobs (venue_slug, kind, what, court_id, title, urgent, created_at) select '${C}', 'fix', 'lights', id, 'Lights, ' || name, true, now() - interval '2 minutes' from courts where venue_slug = '${C}' and is_active order by name limit 1 returning id) insert into ball_boy_tells select id, '${ben.id}' from j;`)

  // ── The club ──
  await visit(d, `/admin/today?venue=${C}`); const card = d.locator(T('today-ball-boy')).first(); ok('Today: “People can’t play” is there', /can’t play/.test(await card.textContent())); await card.scrollIntoViewIfNeeded(); await pic(d, 'today')
  await card.click(); await d.locator(T('bb-list')).waitFor(); const lines = await d.locator(T('bb-line')).allTextContents()
  ok('The list: what stops play is on top; no idea for a manager', /Lights/.test(lines[0]) && /Now/.test(lines[0]) && lines.length === 3 && !lines.some(x => /Music/.test(x)), lines.join(' | ')); ok('…the net is one line for three people', lines.some(x => /Net/.test(x) && /3 people told us/.test(x))); ok('…it fits', await fits(d))
  await visit(o, `/admin/ball-boy?venue=${C}`); ok('The investor also has the idea', (await o.locator(T('bb-line')).allTextContents()).some(x => /Music/.test(x))); await pic(o, 'list')
  await d.locator(T('bb-line'), { hasText: 'Net' }).click(); await d.locator(T('bb-sheet')).waitFor(); await d.locator(T('bb-note-photo')).waitFor(); await pic(d, 'sheet')
  await d.fill(T('bb-reply'), 'New strap coming, fixed by tomorrow'); await d.click(T('bb-take')); await d.locator(T('bb-sheet-status'), { hasText: 'has it' }).waitFor(); ok('The manager taps “I’ve got it”', true)
  await visit(a, `/ball-boy/${id}`); ok('Alice: Dan’s on it, with his message', /Dan’s on it/.test(await a.textContent(T('bb-big'))) && /New strap coming/.test(await a.textContent(T('bb-notes')))); await pic(a, 'on-it', true)
  const bell = sql(`select type from notifications where user_id = '${alice.id}' and type like 'ball_boy%' limit 1`); ok('…her alert opens this page', bell === `ball_boy:/ball-boy/${id}`, bell)
  await d.setInputFiles(T('bb-photo-input'), { name: 'fixed.png', mimeType: 'image/png', buffer: Buffer.from(big, 'base64') }); await d.locator(T('bb-photo')).waitFor(); await d.fill(T('bb-reply'), 'All fixed, good as new'); await d.locator(T('bb-photo')).scrollIntoViewIfNeeded(); await pic(d, 'club-photo')
  await d.click(T('sheet-action')); await d.locator(T('bb-sheet')).waitFor({ state: 'detached' }); await d.locator(T('bb-done')).waitFor(); ok('Sorted: it moves to “Sorted lately”', /Net/.test(await d.textContent(T('bb-done'))))
  await visit(a, `/ball-boy/${id}`); await a.locator(T('bb-note-photo')).nth(1).waitFor(); ok('…and she sees the club’s photo of it fixed', await a.locator(T('bb-note-photo')).nth(1).evaluate(async i => { await i.decode(); return i.naturalWidth > 100 })); ok('Alice: sorted, and Ball Boy is grinning', /Sorted/.test(await a.textContent(T('bb-big'))) && await a.locator('img[data-mood=ok]').count() === 1); await pic(a, 'sorted', true)
  await a.click(T('bb-more')); await a.fill(T('bb-more-text'), 'It’s come off again'); await a.click(T('sheet-action')); await a.locator(`${T('bb-job')}[data-status=new]`).waitFor(); ok('“It’s not sorted” puts it back on the list', sql(`select status from ball_boy_jobs where id = '${id}'`) === 'new')
  await visit(a, '/ball-boy'); ok('It’s under Yours', /Net/.test(await a.textContent(T('bb-yours')))); await pic(a, 'yours', true)

  // ── Each tile's own screen, light and dark ──
  for (const k of ['money', 'lost', 'idea', 'player', 'else']) { await visit(a, `/ball-boy/new?kind=${k}`); ok(`${k}: opens and fits`, await a.locator(T('bb-tell')).isVisible() && await fits(a)); if (k === 'player' || k === 'money') await pic(a, `tell-${k}`, true) }
  await visit(d, '/ball-boy/new?kind=else'); ok('A manager’s “Something else” can go to PadelTech', await d.locator(T('bb-to-padeltech')).isVisible()); await visit(a, '/ball-boy/new?kind=else'); ok('…a player isn’t asked', await a.locator(T('bb-to-padeltech')).count() === 0)
  ok('A made-up address says so', (await visit(a, '/ball-boy/00000000-0000-0000-0000-000000000000')).status === 200 && await a.locator(T('bb-gone')).isVisible())
  ok('Nobody sees someone else’s page', (await visit(o, `/ball-boy/${id}`)) && await o.locator(T('bb-gone')).isVisible())

  // ── A computer ──
  const P = await open(b, 'owner', { colorScheme: 'light', timezoneId: 'Pacific/Auckland' }), p = P.page; await visit(p, `/admin/ball-boy?venue=${C}`)
  ok('Computer: Ball Boy is in the sidebar, no button floating', await p.locator(T('sidebar-ball-boy')).isVisible()); await pic(p, 'computer')
  await p.click(T('sidebar-ball-boy')); await p.waitForURL('**/ball-boy'); await p.locator(T('bb-to-list')).waitFor(); await pic(p, 'computer-whats-up'); ok('…with a way to the club’s list', true)
  ok('No page errors', [A, D, O, P].every(x => x.errors.length === 0), [A, D, O, P].flatMap(x => x.errors).join(' | '))
} finally { wipe() }
await done(b)
