// Stripe's payment page is given the payer's email, so it doesn't ask for it again.
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'
const browser = await chromium.launch()
for (const who of ['alice', 'ben']) {
  const { page } = await open(browser, who)
  const r = await page.evaluate(async () => {
    const res = await fetch('/api/checkout-membership', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planKey: 'club' }) })
    return { status: res.status, body: await res.json().catch(() => ({})) }
  })
  ok(`${who}: payment page opens`, r.status === 200 && !!r.body.url, JSON.stringify(r).slice(0, 200))
  if (r.body.url) {
    await page.goto(r.body.url)
    const shown = await page.getByTestId('payer-email').textContent().catch(() => null)
    ok(`${who}: Stripe is given their own email`, shown === PEOPLE[who].email, `shown ${shown}`)
  }
}
// Session credits can't pay for a booking yet, so packs are off sale (lib/creditPacks.ts), on the page and on the server.
const { page: m } = await open(browser, 'ben', { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, colorScheme: 'dark' }); await m.goto(`${BASE}/membership`); await m.locator('[data-testid=plan-hero]').waitFor()
const off = await m.evaluate(async () => (await fetch('/api/checkout-credits', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ packId: 'pack5' }) })).status)
ok('Session packs can\'t be bought, on the page or behind it', off === 410 && await m.locator('[data-testid=pack]').count() === 0 && !/session pack/i.test(await m.locator('main').innerText()), String(off))
if (process.env.PICS) console.log('PIC|membership|' + (await m.screenshot({ fullPage: true })).toString('base64'))
await done(browser)
