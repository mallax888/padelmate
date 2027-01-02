// Every page on the narrowest phones (320 and 375 wide): nothing scrolls sideways, and no button or link spills past
// the edge of the card it sits in (or the screen).
import { chromium, open, visit, ok, done } from './kit.mjs'
const PAGES = {
  alice: ['/home', '/book', '/mybookings', '/chat', '/find-a-game', '/membership', '/gift', '/lessons', '/players', '/record-match', '/tournaments', '/ladders'],
  owner: ['/admin/money', '/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin?tab=analytics', '/admin?tab=reports', '/admin/setup', '/admin/team', '/admin/report', '/admin/suggestions'],
  desk: ['/admin/setup'],
}
const b = await chromium.launch()
for (const w of [320, 375]) {
  for (const [who, paths] of Object.entries(PAGES)) {
    const o = await open(b, who, { viewport: { width: w, height: 800 } })
    for (const path of paths) {
      const r = await visit(o.page, path)
      await o.page.locator('[data-testid=booking-row]').first().click({ timeout: 1500 }).catch(() => {})
      const spills = await o.page.evaluate(() => {
        const out = []
        for (const el of document.querySelectorAll('main a, main button')) {
          const e = el.getBoundingClientRect()
          if (!el.offsetParent || e.width === 0) continue
          if (e.right > window.innerWidth + 1) { out.push(`${el.innerText.trim().slice(0, 24) || el.getAttribute('aria-label')} past the screen`); continue }
          let p = el.parentElement
          while (p && p !== document.body) {
            const cs = getComputedStyle(p)
            if (parseFloat(cs.borderTopLeftRadius) >= 12 && (cs.borderTopStyle !== 'none' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)') && cs.overflowX === 'visible') {
              const c = p.getBoundingClientRect()
              if (c.width > e.width + 4 && (e.right > c.right + 1 || e.left < c.left - 1)) out.push(`${el.innerText.trim().slice(0, 24) || el.getAttribute('aria-label')} past its card`)
              break
            }
            p = p.parentElement
          }
        }
        return [...new Set(out)].slice(0, 6)
      })
      ok(`${w}px ${who} ${path}: no sideways scroll, nothing past its card`, !r.wide && spills.length === 0, [r.wide ? 'page scrolls sideways' : '', ...spills].filter(Boolean).join('; '))
    }
    await o.ctx.close()
  }
}
await done(b)
