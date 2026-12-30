// The eight pages in the new layout (Players, Starter pack, Numbers, Monthly report, Fee statement, Clubs and fees,
// PadelTech numbers, Launch checklist): what a phone folds away or opens in a pop-up, and what a computer always shows.
import { chromium, open, visit, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const b = await chromium.launch(), SE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
const see = (p, t) => p.locator(`[data-testid=${t}]`).first().isVisible()
const [ph, pc, adm] = await Promise.all([open(b, 'owner', SE), open(b, 'owner'), open(b, 'owner', SE)])
for (const s of [ph, pc]) await s.ctx.addCookies([{ name: 'pc_view', value: 'owner', url: BASE }])
await adm.ctx.addCookies([{ name: 'pc_view', value: 'admin', url: BASE }])
try {
  const p = ph.page, q = pc.page
  // Players
  await visit(p, '/players'); await visit(q, '/players')
  await p.locator('[data-testid=player-row]').first().click(); await p.waitForSelector('[data-testid=player-sheet]')
  ok('Players, phone: a player opens in a pop-up with Message in it', await p.locator('[data-testid=player-sheet] [data-testid=panel-message]').isVisible())
  await p.keyboard.press('Escape'); await p.waitForTimeout(500)
  await p.click('[data-testid=announce-open-phone]'); await p.waitForSelector('#ann-title')
  ok('Players, phone: Write a message opens the message box', await p.isVisible('#ann-title'))
  await q.locator('[data-testid=player-row]').first().click(); await q.waitForTimeout(500)
  ok('Players, computer: a player opens beside the list, no pop-up', await see(q, 'player-panel') && !(await q.locator('[data-testid=player-sheet]').count()) && !(await see(q, 'announce-open-phone')))
  // Starter pack
  await visit(p, '/admin/starter'); await visit(q, '/admin/starter')
  ok('Starter pack, phone: the message is folded away until tapped', !(await see(p, 'launch-text')))
  await p.click('[data-testid=starter-message] button'); ok('…a tap opens it', await see(p, 'launch-text'))
  await p.goto('about:blank'); await p.goto(`${BASE}/admin/starter#launch-message`, { waitUntil: 'networkidle' }); await p.waitForTimeout(400)
  ok('…and a link straight to it opens it too', await see(p, 'launch-text'))
  ok('Starter pack, computer: everything already showing', await see(q, 'launch-text') && await see(q, 'print-poster'))
  // Month pickers
  for (const [name, path, id, item] of [['Monthly report', '/admin/report', 'report-months', 'report-month'], ['Fee statement', '/admin/fees', 'statement-months', 'statement-month']]) {
    await visit(p, path); await p.click(`[data-testid=${id}-change]`); await p.waitForSelector(`[data-testid=${id}]`)
    const a = p.locator(`[data-testid^=${item}-]:not([aria-current=true])[href]`).first(), month = (await a.innerText()).trim().split(' ')[0]
    await a.click(); await p.waitForURL(/month=/); await p.waitForTimeout(500)
    ok(`${name}: Change picks another month`, (await p.innerText(`[data-testid=${id}-now]`)).includes(month), month)
  }
  // Launch checklist
  const a = adm.page; sql('delete from launch_checklist')
  await visit(a, '/platform/launch')
  ok('Launch checklist, phone: two things to do next, groups folded', await a.locator('[data-testid=launch-next-row]').count() === 2 && !(await a.locator('[data-key=company]').isVisible()))
  await a.locator('[data-testid=launch-next-row]').first().click(); await a.waitForTimeout(500)
  ok('…tapping one opens its group', await a.locator('[data-key=company]').isVisible())
  // Clubs and fees
  await visit(a, '/platform')
  ok('Clubs and fees: says how far the launch has got', /\d+ of \d+ done/.test(await a.innerText('[data-testid=launch-link]')))
  await a.locator('[data-testid^=club-live-row-]').first().click(); await a.waitForSelector('[data-testid=club-sheet]')
  ok('Clubs and fees: a club opens with what each choice does', /can find it and book/.test(await a.innerText('[data-testid=club-sheet]')))
  ok('No page errors', !ph.errors.length && !pc.errors.length && !adm.errors.length, [...ph.errors, ...pc.errors, ...adm.errors].join(' | '))
} catch (e) { ok('Ran without an error', false, String(e).slice(0, 300)) }
await done(b)
