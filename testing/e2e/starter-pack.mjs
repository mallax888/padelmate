// The club starter pack: owners and managers get the poster (dark, white, A5 desk card), a launch message for each
// channel with the club's link, "Your first week" with ticks that save (and some that tick themselves), and owners
// alone see how money works. Players can't open it.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done } from './kit.mjs'

const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const V = 'auckland-takapuna'
const ticked = step => sql(`select count(*) from starter_pack where venue_slug = '${V}' and step = '${step}'`) === '1'
sql(`delete from starter_pack where venue_slug = '${V}'`)
const browser = await chromium.launch()
try {
  // Manager
  const d = await open(browser, 'desk', { permissions: ['clipboard-read', 'clipboard-write'] })
  await visit(d.page, '/admin/today')
  ok('Starter pack is in the manager menu', await d.page.locator('aside a[href="/admin/starter"]').count() === 1)
  const v = await visit(d.page, '/admin/starter')
  ok('the starter pack opens for a manager', v.status === 200 && !v.broken && !v.wide && await d.page.locator('[data-testid=starter-pack]').count() === 1)
  ok('…without the owner-only money part', await d.page.locator('[data-testid=starter-money]').count() === 0)
  ok('progress starts with nothing ticked by hand', !ticked('message') && !ticked('poster'))

  const text = await d.page.locator('[data-testid=launch-text]').inputValue()
  ok('the WhatsApp message has the club name and its link', /Pacific Padel Takapuna/.test(text) && /\/c\/auckland-takapuna/.test(text), text.slice(0, 120))
  await d.page.click('[data-testid=channel-email]')
  ok('the email version has a subject line', /^Subject:/.test(await d.page.locator('[data-testid=launch-text]').inputValue()))
  await d.page.click('[data-testid=channel-text]')
  ok('the text version is one short text', (await d.page.locator('[data-testid=launch-text]').inputValue()).length < 160)
  await d.page.click('[data-testid=copy-launch]'); await d.page.waitForTimeout(1200)
  ok('copying the message ticks Day 1', ticked('message'))
  ok('…and the copied words are the message', /book courts on your phone/.test(await d.page.evaluate(() => navigator.clipboard.readText()).catch(() => '')))

  const [popup] = await Promise.all([d.page.waitForEvent('popup', { timeout: 10000 }).catch(() => null), d.page.click('[data-testid=print-poster]')])
  await d.page.waitForTimeout(1200)
  ok('printing the poster opens it and ticks Day 2', !!popup && /\/c\/auckland-takapuna\/poster/.test(popup.url()) && ticked('poster'))
  await popup?.close()

  await visit(d.page, '/admin/starter')
  await d.page.click('[data-testid=tick-week]'); await d.page.waitForTimeout(1200)
  ok('a step can be ticked by hand', ticked('week') && await d.page.locator('[data-testid=step-week]').getAttribute('data-done') === 'yes')
  await d.page.click('[data-testid=tick-week]'); await d.page.waitForTimeout(1200)
  ok('…and unticked', !ticked('week'))
  const hasOpenPlay = sql(`select count(*) from open_matches where venue_slug = '${V}'`) !== '0'
  ok('open play ticks itself when the club has a game', (await d.page.locator('[data-testid=step-open-play]').getAttribute('data-done')) === (hasOpenPlay ? 'yes' : 'no'))
  ok('the progress bar counts the ticks', Number(await d.page.locator('[data-testid=starter-progress]').getAttribute('data-done')) === 2 + (hasOpenPlay ? 1 : 0))
  ok('no page errors', d.errors.length === 0, d.errors.join(' | '))
  await d.ctx.close()

  // Owner
  const o = await open(browser, 'owner')
  await visit(o.page, `/admin/starter?venue=${V}`)
  ok('owners see how money works', await o.page.locator('[data-testid=starter-money]').count() === 1)
  const fee = Number(sql(`select coalesce((select fee_percent from club_stripe_accounts where venue_slug = '${V}'), 3)`))
  const bank = await o.page.locator('[data-testid=money-to-club]').innerText()
  const expected = ((8000 - Math.round(8000 * fee / 100) - 246) / 100).toFixed(2)
  ok('the $80 example uses the club\'s own fee', bank.includes(expected), `${bank} vs ${expected}`)
  for (const [q, look, size] of [['', 'dark', 'a4'], ['?look=light', 'light', 'a4'], ['?size=a5', 'dark', 'a5']]) {
    const pv = await visit(o.page, `/c/${V}/poster${q}`)
    const pl = o.page.locator('[data-testid=poster]')
    ok(`poster ${look} ${size} prints`, pv.status === 200 && await pl.getAttribute('data-look') === look && await pl.getAttribute('data-size') === size)
  }
  ok('the poster shows the opening hours', /Open|Opening hours/.test(await o.page.locator('[data-testid=poster-hours]').innerText()))
  await o.ctx.close()

  // Players can't
  const a = await open(browser, 'alice')
  await visit(a.page, '/admin/starter')
  ok('a player is sent away from the starter pack', !/\/admin\/starter/.test(a.page.url()))
  const r = await a.page.evaluate(async v => (await fetch('/api/admin/starter-pack', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: v, step: 'week' }) })).status, V)
  ok('…and can\'t tick a step', r === 403)
  await a.ctx.close()
} finally {
  sql(`delete from starter_pack where venue_slug = '${V}'`)
}
await done(browser)
