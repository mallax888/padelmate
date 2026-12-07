// Prices are the club's own on every step; a member's discount is shown, and taken off, only on Check and pay — worked
// out to the cent ($70 an hour less 15% is $59.50, not $60).
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-F', '|', '-c', q]).toString().trim()
const money = t => Number((t.match(/\$([\d,]+\.\d\d)/) ?? [])[1]?.replace(/,/g, '') ?? NaN)
const b = await chromium.launch()
const was = sql(`select membership_tier from profiles where id = '${PEOPLE.ben.id}'`)
sql(`update profiles set membership_tier = 'club' where id = '${PEOPLE.ben.id}'`)
try {
  const o = await open(b, 'ben', { viewport: { width: 1280, height: 900 } }); const p = o.page
  await visit(p, '/book?club=auckland-takapuna')
  await p.locator('[data-testid=date-tile]').nth(2).click()
  const lens = await p.locator('[data-testid=length-dial]').allInnerTexts()
  const off = Number(sql(`select min(price_per_hour) from courts where venue_slug = 'auckland-takapuna' and is_active`))
  ok('How long? shows the club price, not the member price', money(lens[1]) === off && money(lens[0]) === off / 2, `${lens.join(' | ')} vs ${off}/hr`)
  await p.locator('[data-testid=length-dial]').nth(1).click()
  await p.getByRole('button', { name: /^10:00 am/ }).click()
  const list = money(await p.locator('[data-testid=booking-summary-price]').innerText())
  ok('Your booking shows the club price while choosing', list === off || list > off, String(list))
  await p.click('[data-testid=court-continue]')
  for (let i = 0; i < 3 && await p.locator('[data-testid=booking-pay-now]').count() === 0; i++) await p.click('[data-testid=confirm-continue]').catch(() => {})
  await p.waitForSelector('[data-testid=pay-discount]', { timeout: 8000 }).catch(() => {})
  const disc = await p.locator('[data-testid=pay-discount]').innerText().catch(() => '')
  const expectSave = Math.round(list * 0.15 * 100) / 100, expectPay = Math.round(list * 0.85 * 100) / 100
  ok('Check and pay: the club price, then the discount as its own line', money(await p.locator('[data-testid=pay-list-price]').innerText().catch(() => '')) === list && /15% off/.test(disc) && money(disc) === expectSave, `${disc} (expected −$${expectSave})`)
  ok('…worked out to the cent', money(await p.locator('[data-testid=booking-summary-price]').innerText()) === expectPay, String(expectPay))
  ok('…and PAY is the discounted price', money(await p.locator('[data-testid=booking-pay-now]').innerText()) === expectPay, await p.locator('[data-testid=booking-pay-now]').innerText())
  ok('No page errors', o.errors.length === 0, o.errors.join(' | '))
  // Without a plan: no discount line at all.
  sql(`update profiles set membership_tier = 'casual' where id = '${PEOPLE.ben.id}'`)
  await visit(p, '/book?club=auckland-takapuna'); await p.locator('[data-testid=date-tile]').nth(2).click(); await p.locator('[data-testid=length-dial]').nth(1).click()
  await p.getByRole('button', { name: /^10:00 am/ }).click(); await p.click('[data-testid=court-continue]')
  for (let i = 0; i < 3 && await p.locator('[data-testid=booking-pay-now]').count() === 0; i++) await p.click('[data-testid=confirm-continue]').catch(() => {})
  ok('No plan: no discount line, PAY is the club price', await p.locator('[data-testid=pay-discount]').count() === 0 && money(await p.locator('[data-testid=booking-pay-now]').innerText()) === list)
} finally {
  sql(`update profiles set membership_tier = '${was}' where id = '${PEOPLE.ben.id}'`)
}
await done(b)
