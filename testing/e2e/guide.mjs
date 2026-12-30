// "How do I…?": managers and investors open it from the menu, find an answer by any word, and each answer's button
// lands on the page it promises with the button the steps talk about. Players never see it.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const b = await chromium.launch(), SE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
const [m, o, a] = await Promise.all([open(b, 'desk', SE), open(b, 'owner'), open(b, 'alice', SE)])
await o.ctx.addCookies([{ name: 'pc_view', value: 'owner', url: BASE }])
const ids = p => p.locator('[data-testid=guide-job]').evaluateAll(e => e.map(x => new URL(x.href).pathname.split('/').pop()))
try {
  // From the menu
  await visit(m.page, '/admin/today'); await m.page.click('[data-testid=tab-more]'); await m.page.click('[data-testid=more-item][href="/admin/guide"]')
  await m.page.waitForSelector('[data-testid=guide]'); ok('Manager, phone: More opens How do I…?', new URL(m.page.url()).pathname === '/admin/guide')
  const mine = await ids(m.page)
  ok('Manager: the everyday jobs, and none of the investor’s', ['move', 'cancel', 'swap', 'prices', 'tournament'].every(x => mine.includes(x)) && !['message', 'import', 'get-paid', 'budget', 'cancel-rule'].some(x => mine.includes(x)), mine.join(' '))
  await visit(o.page, '/admin/money'); await o.page.click('[data-testid=manage-group] a[href="/admin/guide"]'); await o.page.waitForSelector('[data-testid=guide]')
  const all = await ids(o.page); ok('Investor, computer: the menu opens it, with every job', all.length > mine.length && all.includes('get-paid'), String(all.length))

  // Search
  await m.page.fill('[data-testid=guide-search]', 'refund'); await m.page.waitForSelector('[data-testid=guide-found]')
  ok('Typing "refund" brings up cancelling first', (await ids(m.page))[0] === 'cancel')
  await m.page.fill('[data-testid=guide-search]', 'zebra'); ok('A word with no answer says so, and offers a person', await m.page.locator('[data-testid=guide-none] a[href="/contact"]').count() === 1)
  await m.page.fill('[data-testid=guide-search]', 'move'); await m.page.locator('[data-testid=guide-job]').first().click(); await m.page.waitForSelector('[data-testid=guide-answer]')
  ok('An answer: numbered steps and a picture', await m.page.locator('[data-testid=guide-step]').count() === 3 && await m.page.locator('[data-testid=guide-pic]').count() === 1 && /Move a game/.test(await m.page.innerText('h1')))
  await m.page.click('[data-testid=guide-open]'); await m.page.waitForURL(/tab=board/); ok('…and its button opens the Board', new URL(m.page.url()).pathname === '/admin')

  // Every answer's button lands where it says (no bouncing somewhere else), for both people.
  for (const [who, s, list] of [['Manager', m, mine], ['Investor', o, all]]) {
    const bad = []; let at = 0
    await Promise.all([1, 2, 3].map(async () => { const p = await s.ctx.newPage(); while (at < list.length) { const id = list[at++]
      const v = await visit(p, `/admin/guide/${id}`); if (v.wide || v.broken || !(await p.locator('[data-testid=guide-answer]').count())) { bad.push(`${id}: answer`); continue }
      const href = await p.getAttribute('[data-testid=guide-open]', 'href'), want = new URL(href, BASE); const r = await visit(p, href), got = new URL(r.url)
      if (r.status !== 200 || r.broken || got.pathname !== want.pathname || (want.searchParams.get('tab') ?? '') !== (got.searchParams.get('tab') ?? '')) bad.push(`${id}: ${href} went to ${got.pathname}${got.search}`) } await p.close() }))
    ok(`${who}: all ${list.length} answers open, and so does every page they lead to`, bad.length === 0, bad.join(' | '))
  }
  // …and the button the steps name is there when you arrive.
  const there = []; const p = o.page
  for (const [id, sel] of [['block', 'text="Block a court"'], ['message', 'text=/Write a message/'], ['import', 'text=/Choose a file/'], ['league', 'text="+ New"'], ['ladder', 'text="+ New"'], ['invite-manager', 'text="Send invite"'], ['add-court', 'text=/Add a court/'], ['hours', 'text=/Change/'], ['takings', 'text=/Download/'], ['get-paid', 'text=/Get paid/'], ['cancel-rule', 'text=/Free cancellation until/'], ['budget', '[data-testid=budget-save]'], ['tournament', 'text="Start one"']]) {
    await visit(p, `/admin/guide/${id}`); await visit(p, await p.getAttribute('[data-testid=guide-open]', 'href')); await p.waitForTimeout(500)
    if (!(await p.locator(sel).filter({ visible: true }).count())) there.push(id)
  }
  ok('The buttons the steps name are on the page you land on', there.length === 0, there.join(' '))

  // Who can't
  sql(`update profiles set sees_money = false where id = '${PEOPLE.desk.id}'`)
  await visit(m.page, '/admin/guide'); ok('A manager without the money: no money answers', !(await ids(m.page)).some(x => ['remind', 'takings'].includes(x)))
  await visit(m.page, '/admin/guide/takings'); ok('…and the address alone goes back to the list', new URL(m.page.url()).pathname === '/admin/guide')
  sql(`update profiles set sees_money = true where id = '${PEOPLE.desk.id}'`)
  await visit(a.page, '/admin/guide'); ok('A player can’t open it', !(await a.page.locator('[data-testid=guide]').count()))
  ok('No page errors', !m.errors.length && !o.errors.length, [...m.errors, ...o.errors].join(' | '))
} catch (e) { ok('Ran without an error', false, String(e).slice(0, 300)) }
await done(b)
