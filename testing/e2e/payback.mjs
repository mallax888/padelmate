// Paying back the club (return on investment) on Numbers: an owner adds what the club cost to set up in Club settings →
// Budget, and Numbers shows how much is back, when it will all be back, and the return a year; also in the Download.
// Managers can't set it.
import { chromium, open, visit, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const savedCosts = sql(`select coalesce(monthly_cost::text, '') from club_running_costs where venue_slug = '${CLUB}'`)
sql(`insert into venue_settings (venue_slug) values ('${CLUB}') on conflict do nothing; update venue_settings set setup_cost = null, profit_before = null where venue_slug = '${CLUB}'`)
sql(`insert into club_running_costs (venue_slug, monthly_cost) values ('${CLUB}', 2000) on conflict (venue_slug) do update set monthly_cost = 2000`)

const b = await chromium.launch()
try {
  const o = await open(b, 'owner', { viewport: { width: 375, height: 667 } }); const op = o.page
  await visit(op, `/admin/numbers?venue=${CLUB}`)
  ok('No set-up cost yet: Numbers offers to add it', await op.locator('[data-testid=numbers-add-setup]').count() === 1 && await op.locator('[data-testid=numbers-payback]').count() === 0)
  await op.click('[data-testid=numbers-add-setup]'); await op.waitForURL(/admin\/setup/, { timeout: 15000 })
  await op.waitForSelector('[data-testid=setup-cost]', { timeout: 15000 })
  ok('…which opens the Budget box with the set-up cost', await op.locator('[data-testid=setup-cost-box]').count() === 1)
  await op.fill('[data-testid=setup-cost]', '640000'); await op.fill('[data-testid=profit-before]', '5000')
  await op.click('[data-testid=setup-save]'); await op.waitForTimeout(1500)
  ok('Saved for the club', sql(`select setup_cost::int || '|' || profit_before::int from venue_settings where venue_slug = '${CLUB}'`) === '640000|5000')

  await visit(op, `/admin/numbers?venue=${CLUB}`)
  const api = await op.evaluate(async c => (await fetch(`/api/admin/numbers?venue=${c}&p=month`)).json(), CLUB)
  const card = op.locator('[data-testid=numbers-payback]')
  ok('Numbers: Paying back the club card', await card.count() === 1)
  ok('…how much is back, matching the numbers', api.payback?.ready === true && (await op.locator('[data-testid=payback-pct]').textContent()) === `${api.payback.pct}%`, JSON.stringify(api.payback))
  ok('…of the set-up cost', /of \$640\.0k back/.test(await op.locator('[data-testid=payback-back]').innerText()))
  const when = await op.locator('[data-testid=payback-when]').innerText()
  ok('…and when it will all be back (or why not yet)', api.payback.by ? when.includes(api.payback.by) : /All paid back|Too early|Not paying back/.test(when), when)
  ok('…the return a year', (await op.locator('[data-testid=payback-yearly]').innerText()) === (api.payback.yearly == null ? '–' : `${api.payback.yearly}%`))
  ok('…and counts the profit from before', /plus \$5,000 from before/.test(await card.innerText()))
  ok('Change goes back to the Budget box', (await op.getAttribute('[data-testid=payback-change]', 'href'))?.includes('open=budget'))
  ok('No sideways scroll on a phone', !(await op.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)))
  const csv = await op.evaluate(async c => (await fetch(`/api/admin/numbers?venue=${c}&p=month&format=csv`)).text(), CLUB)
  ok('Download includes the set-up cost and payback', /"Set-up cost","640000"/.test(csv) && /"Paid back %"/.test(csv))

  // A manager can't set it
  const d = await open(b, 'desk')
  const res = await d.page.evaluate(async c => (await fetch('/api/admin/setup-cost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, setupCost: 1 }) })).status, CLUB)
  ok('A manager cannot set the set-up cost', res === 403, String(res))
  ok('…and it is unchanged', sql(`select setup_cost::int from venue_settings where venue_slug = '${CLUB}'`) === '640000')

  // Clearing it removes the card
  await op.evaluate(async c => fetch('/api/admin/setup-cost', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, setupCost: '' }) }), CLUB)
  await visit(op, `/admin/numbers?venue=${CLUB}`)
  ok('Clearing the set-up cost removes the card', await op.locator('[data-testid=numbers-payback]').count() === 0)
} catch (e) { ok('Payback test ran without an error', false, String(e).slice(0, 300)) } finally {
  sql(`update venue_settings set setup_cost = null, profit_before = null where venue_slug = '${CLUB}'`)
  sql(savedCosts ? `update club_running_costs set monthly_cost = ${savedCosts} where venue_slug = '${CLUB}'` : `delete from club_running_costs where venue_slug = '${CLUB}'`)
  await done(b)
}
