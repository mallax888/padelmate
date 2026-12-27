// PadelTech numbers: the platform admin sees what PadelTech earned (its fee on card payments), money through the app,
// clubs, players and each club, can switch period and download a spreadsheet; nobody else can open it or download it.
import { chromium, open, visit, ok, done } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const clean = () => sql(`delete from payment_accounts where payment_intent like 'pi_pnum_%'`)
clean()
// Two card payments this month (in New Zealand time) at the test club: $80 and $40, PadelTech's fee $2.40 and $1.20.
const before = sql(`select coalesce(sum(app_fee_cents), 0) || '|' || coalesce(sum(paid_cents), 0) from payment_accounts where to_char(created_at at time zone 'Pacific/Auckland', 'YYYY-MM') = to_char(now() at time zone 'Pacific/Auckland', 'YYYY-MM')`).split('|').map(Number)
sql(`insert into payment_accounts (payment_intent, stripe_account, venue_slug, paid_cents, app_fee_cents, stripe_fee_cents, created_at) values
  ('pi_pnum_1', 'acct_test', 'auckland-takapuna', 8000, 240, 250, now() - interval '1 minute'), ('pi_pnum_2', 'acct_test', 'auckland-takapuna', 4000, 120, 140, now() - interval '2 minutes')`)
const fee = (before[0] + 360) / 100, paid = (before[1] + 12000) / 100
const b = await chromium.launch()
try {
  const o = await open(b, 'owner'); const p = o.page
  await visit(p, '/platform')
  ok('Clubs and fees links to PadelTech numbers', await p.isVisible('[data-testid=numbers-link]'))
  await p.click('[data-testid=numbers-link]'); await p.waitForSelector('[data-testid=platform-numbers]')
  ok('Opens the numbers page', p.url().endsWith('/platform/numbers'))
  const earned = (await p.innerText('[data-testid=pn-earned]')).replace(/[$,]/g, '')
  ok('The big number is what PadelTech earned this month', Math.abs(Number(earned) - fee) < 0.01, `${earned} vs ${fee}`)
  const through = (await p.innerText('[data-testid=pn-paid]')).replace(/[$,]/g, '')
  ok('…and money through the app', Math.abs(Number(through) - paid) < 1, `${through} vs ${paid}`)
  ok('Shows what that means for a year', /\$[\d,]+ a year/.test(await p.innerText('[data-testid=pn-hero]')))
  ok('Six numbers: clubs, coming soon, players, games, come back, average', (await p.locator('[data-testid^=pn-] .text-\\[24px\\]').count()) === 6)
  const rows = await p.locator('[data-testid=pn-club-row]').allInnerTexts()
  ok('The test club is in the club table with its money', rows.some(r => /Takapuna/.test(r)), rows.slice(0, 3).join(' | '))
  ok('Six months in the chart', (await p.locator('[data-testid=pn-chart] [role=img] > div').count()) === 6)
  await p.click('[data-testid=pn-periods] >> text=12 months'); await p.waitForURL(/p=12m/)
  ok('Switching to 12 months works', /12 months/i.test(await p.innerText('[data-testid=pn-hero]')))
  const csv = await p.evaluate(async () => { const r = await fetch('/api/platform/numbers'); return { status: r.status, type: r.headers.get('content-type'), body: await r.text() } })
  ok('Download for investors gives a spreadsheet with the numbers and each club', csv.status === 200 && /text\/csv/.test(csv.type ?? '') && /PadelTech earned,/.test(csv.body) && /Takapuna/.test(csv.body), csv.body.slice(0, 120))
  // Phone: nothing runs off the side.
  await p.setViewportSize({ width: 375, height: 667 }); await visit(p, '/platform/numbers')
  const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  ok('iPhone SE: the page fits the screen', !wide)
  await o.ctx.close()

  for (const who of ['desk', 'alice']) {
    const x = await open(b, who); await x.page.goto('http://localhost:3000/platform/numbers'); await x.page.waitForLoadState('networkidle').catch(() => {})
    ok(`${who === 'desk' ? 'A manager' : 'A player'} can't open PadelTech numbers`, !(await x.page.locator('[data-testid=platform-numbers]').count()))
    const st = await x.page.evaluate(async () => (await fetch('/api/platform/numbers')).status)
    ok(`…or download them`, st === 403, String(st))
    await x.ctx.close()
  }
  const anon = await (await fetch('http://localhost:3000/api/platform/numbers')).status
  ok('Signed out: no download', anon === 401, String(anon))
} catch (e) { ok('Platform numbers test ran without an error', false, String(e).slice(0, 300)) } finally {
  clean()
  await done(b)
}
