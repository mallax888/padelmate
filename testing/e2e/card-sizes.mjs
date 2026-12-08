// "Bubbles" (cards) the same size on every page: cards side by side in a row are the same height (computer and
// phone), and where a page has a main column and a side column, both columns end level on a computer.
import { chromium, open, visit, ok, done } from './kit.mjs'
const PAGES = {
  alice: ['/home', '/book', '/mybookings', '/find-a-game', '/membership', '/gift', '/lessons', '/players', '/record-match', '/tournaments', '/ladders'],
  owner: ['/admin/money', '/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin?tab=analytics', '/admin?tab=reports', '/admin/setup', '/admin/team', '/admin/report', '/admin/suggestions', '/admin/starter', '/admin/fees'],
}
const measure = () => {
  const isCard = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect()
    return parseFloat(cs.borderTopLeftRadius) >= 14 && (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none') && r.width >= 120 && r.height >= 56 && el.offsetParent !== null && el.tagName !== 'BUTTON' && !el.closest('[role=dialog]') }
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
  // A column that is itself a card ends where the card ends (not where its last inner row does).
  const lowest = root => { if (isCard(root)) return Math.round(root.getBoundingClientRect().bottom); let m = 0; root.querySelectorAll('*').forEach(e => { if (isCard(e)) m = Math.max(m, e.getBoundingClientRect().bottom) }); return Math.round(m) }
  const cols = []
  document.querySelectorAll('main *').forEach(g => {
    const cs = getComputedStyle(g); if (cs.display !== 'grid' || cs.gridTemplateColumns.split(' ').length !== 2) return
    const kids = [...g.children].filter(k => k.offsetParent !== null); if (kids.length !== 2) return
    const [a, c] = kids, ra = a.getBoundingClientRect(), rc = c.getBoundingClientRect()
    // Side by side (the side panel may start a little lower, level with the first card, so tops aren't compared).
    if (Math.abs(ra.top - rc.top) > 200 || ra.width < 300 || rc.width < 200) return
    // A list of separate cards (marked data-list, like tournaments or bookings) is never stretched: a single tall row would look odd.
    if (a.querySelector('[data-list]')) return
    const ba = lowest(a), bc = lowest(c); if (ba && bc && Math.abs(ba - bc) > 6) cols.push(`${g.getAttribute('data-testid') || 'two columns'}: ${ba} vs ${bc}`)
  })
  // Phone: a card alone on its row is the full width, like the cards above and below it.
  const narrow = []
  if (window.innerWidth < 600) {
    const boxes = outer.map(c => ({ c, r: c.getBoundingClientRect() }))
    const full = Math.max(...boxes.map(x => Math.round(x.r.width)))
    for (const x of boxes) if (boxes.filter(y => Math.abs(y.r.top - x.r.top) <= 6).length === 1 && full - x.r.width > 6) narrow.push(`${name(x.c)} ${Math.round(x.r.width)} of ${full}`)
  }
  return { rows, cols, narrow }
}
const b = await chromium.launch()
for (const [vw, vh] of [[1280, 900], [390, 844]]) {
  const rowsBad = [], colsBad = [], narrowBad = []
  for (const [who, paths] of Object.entries(PAGES)) {
    const o = await open(b, who, { viewport: { width: vw, height: vh } })
    for (const path of paths) {
      await visit(o.page, path); await o.page.waitForTimeout(1000)
      const r = await o.page.evaluate(measure)
      r.rows.forEach(x => rowsBad.push(`${path}: ${x}`))
      r.narrow.forEach(x => narrowBad.push(`${path}: ${x}`))
      if (vw > 1024) r.cols.forEach(x => colsBad.push(`${path}: ${x}`))
    }
    await o.ctx.close()
  }
  ok(`${vw === 390 ? 'Phone' : 'Computer'}: cards side by side are the same height on every page`, rowsBad.length === 0, rowsBad.join(' | '))
  if (vw > 1024) ok('Computer: main and side columns end level on every page', colsBad.length === 0, colsBad.join(' | '))
  else ok('Phone: no card is left half-width on its own', narrowBad.length === 0, narrowBad.join(' | '))
}
await done(b)
