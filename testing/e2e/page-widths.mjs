// Every page uses the one page width (1100 on a computer): the content reaches the same right edge on every page, side
// panels line up with the first card of their list, and nothing makes the page scroll sideways (computer or phone).
import { chromium, open, visit, ok, done } from './kit.mjs'
const PAGES = {
  alice: ['/home', '/book', '/mybookings', '/find-a-game', '/membership', '/lessons', '/gift', '/players', '/record-match', '/tournaments', '/ladders'],
  owner: ['/admin/money', '/admin/today', '/admin?tab=board', '/admin/setup', '/admin/team', '/admin/report', '/admin/suggestions'],
}
const b = await chromium.launch()
for (const [who, paths] of Object.entries(PAGES)) {
  const c = await open(b, who, { viewport: { width: 1440, height: 900 } })
  const p = await open(b, who, { viewport: { width: 390, height: 844 } })
  for (const path of paths) {
    await visit(c.page, path); await c.page.waitForTimeout(300)
    const r = await c.page.evaluate(() => {
      const wrap = document.querySelector('main > div')
      const box = wrap.getBoundingClientRect()
      const right = Math.max(...[...wrap.querySelectorAll('*')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().right))
      const grid = document.querySelector('[data-testid=side-panel-layout]')
      let aligned = null
      if (grid && window.matchMedia('(min-width: 1024px)').matches) {
        const side = grid.querySelector('[data-testid=side-panel]'), first = side?.firstElementChild
        const vis = first && [...side.querySelectorAll(':scope > *')].find(e => e.offsetParent)
        aligned = { panelTop: vis ? Math.round(vis.getBoundingClientRect().top) : null }
      }
      return { width: Math.round(box.width), gap: Math.round(box.right - right), sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, aligned }
    })
    ok(`${who} ${path}: one page width (1100), used to the right edge`, r.width === 1100 && r.gap <= 2 && !r.sideways, JSON.stringify(r))
    await visit(p.page, path)
    const side = await p.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    ok(`${who} ${path}: no sideways scroll on a phone`, !side)
  }
  await c.ctx.close(); await p.ctx.close()
}
// The side panel starts level with the first card of each page.
const a = await open(b, 'alice', { viewport: { width: 1440, height: 900 } })
for (const [path, first] of [['/mybookings', '[data-testid=booking-row]'], ['/book', '[data-testid=open-question]'], ['/record-match', '[data-testid=open-question]'],
  ['/find-a-game', '[data-testid=your-level]'], ['/gift', '[data-testid=gift-buy-card]'], ['/tournaments', '[data-testid=tournament-row]']]) {
  await visit(a.page, path); await a.page.waitForTimeout(900)
  const tops = await a.page.evaluate(sel => {
    const card = document.querySelector(sel)
    const side = [...document.querySelectorAll('[data-testid=side-panel] *')].find(e => e.offsetParent && e.getBoundingClientRect().height > 20)
    return card && side ? [Math.round(card.getBoundingClientRect().top), Math.round(side.getBoundingClientRect().top)] : null
  }, first)
  if (tops === null && path === '/tournaments') { ok(`${path}: (no tournaments in this data)`, true); continue }
  ok(`${path}: side panel lines up with the first card`, !!tops && Math.abs(tops[0] - tops[1]) <= 2, JSON.stringify(tops))
}
await done(b)
