// Light and dark mode on a phone: every bit of text on the main player and owner pages reads against its background
// (at least 3:1, the bar for large and bold text; body text is checked at the same bar to catch the clearly faint).
import { chromium, open, visit, ok, done } from './kit.mjs'
const PAGES = {
  alice: ['/home', '/book', '/mybookings', '/chat', '/find-a-game', '/membership', '/gift', '/lessons', '/players', '/tournaments', '/ladders'],
  owner: ['/admin/money', '/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin?tab=analytics', '/admin?tab=reports', '/admin/setup', '/admin/team', '/admin/report', '/admin/suggestions'],
  desk: ['/admin/setup'],
}
const b = await chromium.launch()
for (const scheme of ['dark', 'light']) for (const [who, paths] of Object.entries(PAGES)) {
  const o = await open(b, who, { viewport: { width: 390, height: 844 }, colorScheme: scheme })
  for (const path of paths) {
    await visit(o.page, path)
    const bad = await o.page.evaluate(() => {
      const lum = c => { const m = c.match(/[\d.]+/g); if (!m) return null; const [r, g, b, a = 1] = m.map(Number); if (a < 0.5) return null; const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
      const bgOf = el => { for (let p = el; p; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.backgroundImage !== 'none') return null; const l = lum(cs.backgroundColor); if (l !== null) return l } return lum(getComputedStyle(document.body).backgroundColor) }
      const out = []
      for (const el of document.querySelectorAll('main *')) {
        if (!el.offsetParent || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue
        if (el.closest('[disabled], [aria-disabled=true]')) continue
        const fg = lum(getComputedStyle(el).color), bg = bgOf(el)
        if (fg === null || bg === null) continue
        const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
        if (ratio < 3) out.push(`"${el.textContent.trim().slice(0, 28)}" ${ratio.toFixed(1)}:1`)
      }
      return [...new Set(out)].slice(0, 5)
    })
    ok(`${scheme === 'dark' ? 'Dark' : 'Light'} mode ${who} ${path}: all text readable`, bad.length === 0, bad.join('; '))
  }
  await o.ctx.close()
}
await done(b)
