// While a menu or pop-up is open, the page behind it stays still: a finger dragged over the menu, the shaded part or
// the bottom bar never moves the page; the page is where you left it afterwards, and scrolls again. A long menu still
// scrolls itself. On a phone only one tab at the bottom is lit.
import { chromium, open, visit, ok, done } from './kit.mjs'
const CLUB = 'auckland-takapuna', b = await chromium.launch()
const phone = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
const y = p => p.evaluate(() => Math.round(scrollY))
// A real finger: down, ten small moves, a short hold (so it doesn't fling), up
const drag = async (p, x, from, by) => {
  const c = await p.context().newCDPSession(p), at = v => [{ x, y: v, id: 1 }]
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) })
  for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + by * i / 10) }); await p.waitForTimeout(16) }
  await p.waitForTimeout(60); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(250); await c.detach()
}
const shade = p => p.evaluate(() => { for (let v = innerHeight - 90; v > 60; v -= 8) { const e = document.elementFromPoint(187, v); if (e?.matches('.fixed.inset-0')) return v } return 0 })
async function still(p, name, openIt, closeIt, box) {
  await drag(p, 187, 420, -160); const was = await y(p)
  ok(`${name}: the page scrolls before it opens`, was > 40, was)
  await openIt(); await p.waitForTimeout(450)
  ok(`${name}: opens without moving the page`, await y(p) === was, `${was} -> ${await y(p)}`)
  const r = await p.locator(box).last().boundingBox(), at = [r.y + Math.min(r.height / 2, 200), await shade(p), 640].filter(v => v > 0)
  for (const v of at) { await drag(p, 187, Math.min(v, 640), -140); await drag(p, 187, Math.min(v, 560), 70) }
  ok(`${name}: dragging over it, the shade and the bottom bar leaves the page still`, await y(p) === was, `${was} -> ${await y(p)}`)
  await closeIt(); await p.waitForTimeout(450)
  ok(`${name}: closed, the page is where you left it`, await y(p) === was, `${was} -> ${await y(p)}`)
  await drag(p, 187, 420, -90); const down = await y(p); await drag(p, 187, 300, 300)
  ok(`${name}: and it scrolls again`, down !== was || await y(p) < was, `${was} -> ${down} -> ${await y(p)}`)
}
const lit = p => p.evaluate(() => [...document.querySelectorAll('[data-testid=tab-bar] a, [data-testid=tab-bar] button')].filter(e => { const c = getComputedStyle(e).backgroundColor; return c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent' }).map(e => e.innerText.trim()).join(', '))
await Promise.all([
  (async () => {
    const o = await open(b, 'owner', phone), p = o.page; await visit(p, `/admin/money?venue=${CLUB}`)
    const more = () => p.locator('[data-testid=tab-more]').click()
    ok('Money: only Money is lit', await lit(p) === 'Money', await lit(p))
    await more(); await p.waitForTimeout(400); ok('More open: only More is lit', await lit(p) === 'More', await lit(p)); await more(); await p.waitForTimeout(400)
    ok('More closed: Money is lit again', await lit(p) === 'Money', await lit(p))
    await still(p, 'More', more, more, '[data-testid=more-menu]')
    await visit(p, `/admin/numbers?venue=${CLUB}`)
    await still(p, 'Bell', () => p.locator('button[aria-label^="Notifications"]:visible').first().click(), () => p.locator('[data-testid=notif-close]').click(), '[data-testid=notif-panel]')
    ok('No page errors (owner)', o.errors.length === 0, o.errors.join(' | '))
  })(),
  (async () => {
    const o = await open(b, 'owner', phone), p = o.page; await visit(p, `/admin/setup?venue=${CLUB}`)
    await still(p, 'Club settings drawer', () => p.locator('[data-testid^=setting-][aria-haspopup=dialog]').nth(3).evaluate(e => e.click()), () => p.locator('[data-testid=settings-drawer-close]').click(), '[data-testid=settings-drawer] > *')
    await visit(p, `/admin/numbers?venue=${CLUB}`)
    await still(p, 'Club picker', () => p.locator('[data-testid=club-picker]').evaluate(e => e.click()), () => p.keyboard.press('Escape'), '[data-testid=club-picker-panel]')
  })(),
  (async () => {
    // The smallest phone on its side: the menu is taller than the screen and scrolls by itself
    const o = await open(b, 'alice', { viewport: { width: 667, height: 300 }, isMobile: true, hasTouch: true }), p = o.page; await visit(p, '/home')
    await p.locator('[data-testid=tab-more]').click(); await p.waitForTimeout(400)
    const top = () => p.evaluate(() => document.querySelector('[data-testid=more-menu]').scrollTop)
    await drag(p, 300, 200, -120); ok('A long menu still scrolls itself, and not the page', await top() > 20 && await y(p) === 0, `${await top()} / ${await y(p)}`)
    for (let i = 0; i < 4; i++) await drag(p, 300, 200, -130); ok('…even at its end, the page stays still', await y(p) === 0, await y(p))
  })(),
  (async () => {
    const o = await open(b, 'owner', { viewport: { width: 1280, height: 700 } }), p = o.page; await visit(p, `/admin/setup?venue=${CLUB}&open=budget`)
    await p.locator('[data-testid=budget-settings]').waitFor({ timeout: 10000 }); await p.mouse.move(300, 400); await p.mouse.wheel(0, 300); await p.waitForTimeout(300)
    ok('Computer: the page behind an open setting stays still', await y(p) === 0, await y(p))
    for (const path of [`/admin/numbers?venue=${CLUB}`, `/admin/today?venue=${CLUB}`]) { await visit(p, path); await p.mouse.move(700, 400); await p.mouse.wheel(0, 200); await p.waitForTimeout(300); ok(`Computer: ${path.split('?')[0]} scrolls when nothing is open`, await y(p) > 50, await y(p)) }
  })(),
])
await done(b)
