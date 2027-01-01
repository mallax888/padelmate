// A tab left open across an update asks for a file that's gone when you tap a page: the app reloads itself once and the
// page opens, instead of "Something went wrong". If it's still gone it doesn't reload for ever.
import { chromium, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch(), healed = p => p.evaluate(() => !!sessionStorage.getItem('padeltech-healed-at'))
for (const forGood of [false, true]) {
  const s = await open(b, 'alice', { viewport: { width: 1440, height: 900 } }), p = s.page; let gone = false, loads = 0, asked = 0, again = false
  await p.route(/_next\/static\/chunks\/app\/.*wallet\/page/, r => (gone && (forGood || !again) ? (asked++, r.fulfill({ status: 404, body: '' })) : r.continue()))
  await visit(p, '/home'); await p.waitForTimeout(500); p.on('load', () => loads++); p.on('request', r => { if (r.isNavigationRequest()) again = true }); gone = true
  await p.locator('a[href="/wallet"]:visible').first().click()
  if (!forGood) {
    const there = await p.getByRole('heading', { name: 'Padel Wallet' }).waitFor({ timeout: 12000 }).then(() => true).catch(() => false)
    for (let i = 0; i < 40 && !loads; i++) await p.waitForTimeout(100) // the heading shows a moment before the page counts as loaded
    ok('A tap on a page whose file is gone: the app reloads itself and the page opens', there && asked > 0 && loads === 1 && await healed(p), `there ${there}, asked ${asked}, ${loads} loads`)
  } else { await p.waitForTimeout(5000); ok('…and if it is gone for good, it stops after one reload', asked > 0 && loads === 1 && await healed(p), `asked ${asked}, ${loads} loads`) }
  await s.ctx.close()
}
await done(b)
