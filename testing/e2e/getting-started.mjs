// The "Getting started" card on Today and the printable desk guide: each step ticks itself from the club's own data,
// the desk guide carries the club's QR code and link, the front desk sees only their tips (never money), hiding is per
// person, the card goes once every step is done, and nobody outside the club team can touch it.
import { chromium, open, visit, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const hours = sql(`select coalesce(hours::text, '') from venue_settings where venue_slug = '${CLUB}'`)
const restore = () => sql(`update venue_settings set hours = ${hours ? `'${hours.replace(/'/g, "''")}'::jsonb` : 'null'} where venue_slug = '${CLUB}'; delete from getting_started where venue_slug = '${CLUB}'`)
sql(`delete from getting_started where venue_slug = '${CLUB}'; update venue_settings set hours = null where venue_slug = '${CLUB}'`)
const stepDone = async (p, k) => p.locator(`[data-testid=start-step-${k}]`).getAttribute('data-done')

const b = await chromium.launch()
try {
  // Owner, on a phone.
  const o = await open(b, 'owner', { viewport: { width: 390, height: 844 } }); const p = o.page
  let v = await visit(p, `/admin/today?venue=${CLUB}`)
  ok('Owner: Today shows Getting started', await p.locator('[data-testid=getting-started]').count() === 1)
  ok('It names the club', /Get Pacific Padel Takapuna ready|Get .*Takapuna.* ready/.test(await p.locator('[data-testid=getting-started] h2').textContent() ?? ''))
  ok('Phone: nothing scrolls sideways', !v.wide)
  ok('Log in, team and first booking are ticked; hours and desk guide are not',
    (await stepDone(p, 'login')) === 'yes' && (await stepDone(p, 'team')) === 'yes' && (await stepDone(p, 'first')) === 'yes' && (await stepDone(p, 'setup')) === 'no' && (await stepDone(p, 'desk')) === 'no')
  ok('Progress: 3 of 5 done', (await p.locator('[data-testid=start-progress]').textContent())?.trim() === '3 of 5 done')
  const big = p.locator('[data-testid=start-step-setup] a.btn-main-lime')
  ok('The next step has the lime button, to Club settings', await big.count() === 1 && (await big.getAttribute('href'))?.startsWith('/admin/setup?venue=' + CLUB))

  await p.click('[data-testid=start-tab-desk]')
  const deskText = await p.locator('[data-testid=getting-started]').textContent() ?? ''
  ok('Front desk tab: the shift tips', await p.locator('[data-testid^=start-tip-]').count() === 5 && /Didn't turn up/.test(deskText))
  ok('Front desk tab: no money', !/\$\d/.test(deskText))
  await p.click('[data-testid=start-tab-owner]')

  // Print the desk guide from the card: a new tab with the guide, and the step ticks.
  const [tab] = await Promise.all([p.context().waitForEvent('page'), p.click('[data-testid=start-step-desk] [data-testid=start-go-desk-sheet]')])
  await tab.waitForLoadState('networkidle')
  ok('The desk guide opens in a new tab', /\/c\/auckland-takapuna\/desk-sheet$/.test(new URL(tab.url()).pathname))
  ok('Desk guide: the club, its QR code and its link', /Takapuna/.test(await tab.locator('[data-testid=desk-sheet-club]').textContent() ?? '')
    && await tab.locator('[data-testid=desk-sheet-qr] svg').count() === 1 && /\/c\/auckland-takapuna$/.test((await tab.locator('[data-testid=desk-sheet-link]').textContent() ?? '').trim()))
  const sheet = await tab.locator('[data-testid=desk-sheet]').textContent() ?? ''
  const cheapest = Number(sql(`select min(price_per_hour) from courts where venue_slug = '${CLUB}' and is_active`)).toFixed(2)
  ok('Desk guide: the PAY button shows the club\'s own price', sheet.includes(`PAY $${cheapest} →`), `${cheapest} / ${sheet.match(/PAY[^b]*/)?.[0]}`)
  ok('Desk guide: owner and front desk steps', /Investor · first day/i.test(sheet) && /Front desk · every shift/i.test(sheet) && /Menu › Team/.test(sheet) && /Didn't turn up/.test(sheet))
  ok('Desk guide: never says padelclub', !/padelclub/i.test(await tab.content()))
  ok('Desk guide: print button', await tab.locator('[data-testid=desk-sheet-print]').count() === 1)
  await tab.close()
  await p.waitForTimeout(1500)
  ok('Opening it is recorded', sql(`select count(*) from getting_started where venue_slug = '${CLUB}' and desk_sheet_at is not null`) === '1')
  await visit(p, `/admin/today?venue=${CLUB}`)
  ok('Progress: 4 of 5 done', (await p.locator('[data-testid=start-progress]').textContent())?.trim() === '4 of 5 done')

  // Saving opening hours finishes it: the card goes.
  sql(`update venue_settings set hours = '{"mon":{"open":"07:00","close":"22:00"},"tue":{"open":"07:00","close":"22:00"},"wed":{"open":"07:00","close":"22:00"},"thu":{"open":"07:00","close":"22:00"},"fri":{"open":"07:00","close":"22:00"},"sat":{"open":"07:00","close":"22:00"},"sun":{"open":"07:00","close":"22:00"}}'::jsonb where venue_slug = '${CLUB}'`)
  await visit(p, `/admin/today?venue=${CLUB}`)
  ok('All five done: the card goes away', await p.locator('[data-testid=getting-started]').count() === 0)

  // Back to a club still setting up, for the front desk and hiding.
  sql(`delete from getting_started where venue_slug = '${CLUB}'; update venue_settings set hours = null where venue_slug = '${CLUB}'`)
  const d = await open(b, 'desk', { viewport: { width: 390, height: 844 } }); const dp = d.page
  await visit(dp, `/admin/today?venue=${CLUB}`)
  const card = await dp.locator('[data-testid=getting-started]').textContent() ?? ''
  ok('Front desk: sees their shift tips', /Your shift at/.test(card) && await dp.locator('[data-testid^=start-tip-]').count() === 5)
  ok('Front desk: no owner steps, no progress, no money', await dp.locator('[data-testid^=start-step-]').count() === 0 && await dp.locator('[data-testid=start-progress]').count() === 0 && !/\$\d/.test(card))
  await dp.click('[data-testid=start-hide]'); await dp.waitForTimeout(1500)
  ok('Front desk: Got it hides it', await dp.locator('[data-testid=getting-started]').count() === 0)
  await visit(dp, `/admin/today?venue=${CLUB}`)
  ok('…and it stays hidden', await dp.locator('[data-testid=getting-started]').count() === 0)
  await visit(p, `/admin/today?venue=${CLUB}`)
  ok('Hiding is per person: the owner still sees it', await p.locator('[data-testid=getting-started]').count() === 1)
  await p.click('[data-testid=start-hide]'); await p.waitForTimeout(1500)
  await visit(p, `/admin/today?venue=${CLUB}`)
  ok('Owner: Hide this card hides it', await p.locator('[data-testid=getting-started]').count() === 0)

  // Club settings: the booking link card links the desk guide.
  await visit(p, `/admin/setup?venue=${CLUB}&open=booking-link`)
  await p.waitForSelector('[data-testid=desk-sheet-link-card]', { timeout: 5000 }).catch(() => {})
  ok('Club settings: Desk guide next to the posters', await p.locator('[data-testid=desk-sheet-link-card]').count() >= 1)

  // Nobody else.
  const a = await open(b, 'alice')
  const r = await a.page.evaluate(async c => (await fetch('/api/admin/getting-started', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, action: 'hide' }) })).status, CLUB)
  ok('A player cannot use it', r === 403, String(r))
  const anon = await open(b, null)
  const r2 = await anon.page.evaluate(async c => (await fetch('/api/admin/getting-started', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, action: 'hide' }) })).status, CLUB).catch(() => 0)
  ok('Signed out cannot use it', r2 === 401 || r2 === 0, String(r2))
  const offClub = 'auckland-brownsbay'
  ok('(Browns Bay is switched off)', sql(`select count(*) from venue_settings where venue_slug = '${offClub}' and is_live`) === '0')
  const off = await anon.page.goto(`${BASE}/c/${offClub}/desk-sheet`)
  ok('A club that is not live has no desk guide', off?.status() === 404)
} finally {
  restore()
}
await done(b)
