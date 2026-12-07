// "Bubbles" (cards) the same size on every page: cards side by side in a row are the same height (computer and
// phone), and where a page has a main column and a side column, both columns end level on a computer.
import { chromium, open, visit, ok, done } from './kit.mjs'
const PAGES = {
  alice: ['/home', '/book', '/mybookings', '/find-a-game', '/membership', '/gift', '/lessons', '/players', '/record-match', '/tournaments', '/ladders'],
  owner: ['/admin/money', '/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin?tab=analytics', '/admin?tab=reports', '/admin/setup', '/admin/team', '/admin/report', '/admin/suggestions', '/admin/starter', '/admin/fees'],
}
const measure = () => {
  const isCard = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect()
    return parseFloat(cs.borderTopLeftRadius) >= 14 && (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none') && r.width >= 120 && r.height >= 56 && el.offsetParent !== null && el.tagName !== 'BUTTON' && el.tagName !== 'A' && !el.closest('[role=dialog]') }
  const cards = [...document.querySelectorAll('main *')].filter(isCard)
  const outer = cards.filter(c => !cards.some(o => o !== c && o.contains(c)))
  const name = el => el.getAttribute('data-testid') || (el.innerText || '').trim().split('\n')[0].slice(0, 28)
  const rows = []
  // Cards in one grid or flex row (same parent row), same top: same height.
  const byParent = new Map()
  for (const c of outer) { const k = c.parentElement; byParent.set(k, [...(byParent.get(k) ?? []), c]) }
  for (const [, list] of byParent) {
    const tops = new Map()
    for (const c of list) { const t = Math.round(c.getBoundingClientRect().top / 4); tops.set(t, [...(tops.get(t) ?? []), c]) }
    for (const [, row] of tops) if (row.length > 1) { const hs = row.map(c => Math.round(c.getBoundingClientRect().height)); if (Math.max(...hs) - Math.min(...hs) > 4) rows.push(row.map((c, i) => `${name(c)}=${hs[i]}`).join(', ')) }
  }
  // Two columns side by side: both end level.
  const lowest = root => { let m = 0; root.querySelectorAll('*').forEach(e => { if (isCard(e)) m = Math.max(m, e.getBoundingClientRect().bottom) }); return Math.round(m) }
  const cols = []
  document.querySelectorAll('main *').forEach(g => {
    const cs = getComputedStyle(g); if (cs.display !== 'grid' || cs.gridTemplateColumns.split(' ').length !== 2) return
    const kids = [...g.children].filter(k => k.offsetParent !== null); if (kids.length !== 2) return
    const [a, c] = kids, ra = a.getBoundingClientRect(), rc = c.getBoundingClientRect()
    if (Math.abs(ra.top - rc.top) > 8 || ra.width < 300 || rc.width < 200) return
    const ba = lowest(a), bc = lowest(c); if (ba && bc && Math.abs(ba - bc) > 6) cols.push(`${g.getAttribute('data-testid') || 'two columns'}: ${ba} vs ${bc}`)
  })
  return { rows, cols }
}
const b = await chromium.launch()
for (const [vw, vh] of [[1280, 900], [390, 844]]) {
  const rowsBad = [], colsBad = []
  for (const [who, paths] of Object.entries(PAGES)) {
    const o = await open(b, who, { viewport: { width: vw, height: vh } })
    for (const path of paths) {
      await visit(o.page, path); await o.page.waitForTimeout(1000)
      const r = await o.page.evaluate(measure)
      r.rows.forEach(x => rowsBad.push(`${path}: ${x}`))
      if (vw > 1024) r.cols.forEach(x => colsBad.push(`${path}: ${x}`))
    }
    await o.ctx.close()
  }
  ok(`${vw === 390 ? 'Phone' : 'Computer'}: cards side by side are the same height on every page`, rowsBad.length === 0, rowsBad.join(' | '))
  if (vw > 1024) ok('Computer: main and side columns end level on every page', colsBad.length === 0, colsBad.join(' | '))
}
await done(b)
