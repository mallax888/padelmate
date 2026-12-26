// Stripe's payment page is given the payer's email, so it doesn't ask for it again.
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'
const browser = await chromium.launch()
for (const who of ['alice', 'ben']) {
  const { page } = await open(browser, who)
  const r = await page.evaluate(async () => {
    const res = await fetch('/api/checkout-credits', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ packId: 'pack5' }) })
    return { status: res.status, body: await res.json().catch(() => ({})) }
  })
  ok(`${who}: payment page opens`, r.status === 200 && !!r.body.url, JSON.stringify(r).slice(0, 200))
  if (r.body.url) {
    await page.goto(r.body.url)
    const shown = await page.getByTestId('payer-email').textContent().catch(() => null)
    ok(`${who}: Stripe is given their own email`, shown === PEOPLE[who].email, `shown ${shown}`)
  }
}
await done(browser)
