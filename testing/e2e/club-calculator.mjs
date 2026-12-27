// The new club calculator: open to anyone from the Club investor door; the answer changes as sliders move, the sums
// add up, it says honestly when the fee isn't covered, and it fits an iPhone SE.
import { chromium, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
const num = s => Number(String(s).replace(/[^\d.−-]/g, '').replace('−', '-'))
try {
  const o = await open(b, null, { viewport: { width: 1280, height: 900 } }); const p = o.page
  await visit(p, '/')
  await p.click('[data-testid=door-owner], [data-testid^=door-][data-door=owner]').catch(() => {})
  const link = p.locator('[data-testid=door-calculator]:visible').first()
  if (await link.count()) { await link.click(); await p.waitForURL(/\/club\/calculator/) } else await visit(p, '/club/calculator')
  ok('Signed out, the calculator opens', await p.isVisible('[data-testid=club-calculator]'))
  const read = async () => ({ now: num(await p.innerText('[data-testid=calc-now] b')), with: num(await p.innerText('[data-testid=calc-with] b')), fee: num(await p.innerText('[data-testid=calc-fee] b')), keep: num(await p.innerText('[data-testid=calc-keep] b')), extra: num(await p.innerText('[data-testid=calc-extra-month]')) })
  const a = await read()
  ok('The sums add up: with PadelTech − fee = keep', Math.abs(a.with + a.fee - a.keep) <= 1, JSON.stringify(a))
  ok('…and keep − now = the extra each month', Math.abs(a.keep - a.now - a.extra) <= 1, JSON.stringify(a))
  ok('The fee is 3% of the takings', Math.abs(-a.fee - a.with * 0.03) <= 1, JSON.stringify(a))
  // More courts → more money
  await p.locator('[data-testid=calc-courts]').fill('8')
  const b8 = await read()
  ok('Moving a slider changes the answer straight away', b8.now > a.now * 1.9 && (await p.innerText('[data-testid=calc-courts-value]')) === '8', JSON.stringify(b8))
  // No extra bookings: it says the fee costs money, not a made-up gain
  await p.locator('[data-testid=calc-extra]').fill('0')
  const z = await read()
  ok('With no extra bookings it shows the fee as a cost, honestly', z.extra < 0 && /costs/i.test(await p.innerText('[data-testid=calc-answer]')), JSON.stringify(z))
  ok('It says it is a guide and shows the average price it uses', /guide, not a promise/.test(await p.innerText('[data-testid=calc-note]')) && /\$\d+\.\d\d an hour/.test(await p.innerText('[data-testid=calc-note]')))
  ok('Bring my club goes to Start your club', (await p.getAttribute('[data-testid=calc-start]', 'href')) === '/club')
  await o.ctx.close()

  const m = await open(b, null, { viewport: { width: 375, height: 667 } })
  await visit(m.page, '/club/calculator')
  const wide = await m.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  ok('iPhone SE: it fits the screen', !wide)
  ok('iPhone SE: sliders come first, then the answer', await m.page.evaluate(() => document.querySelector('[data-testid=calc-courts]').getBoundingClientRect().top < document.querySelector('[data-testid=calc-answer]').getBoundingClientRect().top))
  await m.ctx.close()
} catch (e) { ok('Calculator test ran without an error', false, String(e).slice(0, 300)) } finally {
  await done(b)
}
