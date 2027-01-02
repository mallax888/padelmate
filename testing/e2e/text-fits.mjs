// No words cut off or running out of their box, on every page, on a small iPhone (375) and the smallest phones (320).
// It also catches code showing where words should be (\u203a, undefined, NaN, [object Object]).
// A row meant to be swiped sideways is fine; so is text that ends in "…" on purpose.
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const today = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const B = sql(`select id from bookings where user_id = '${PEOPLE.alice.id}' and status = 'confirmed' order by date desc limit 1`)
const b = await chromium.launch()
const o = await open(b, 'owner')
const t = await o.page.evaluate(async x => (await fetch('/api/tournaments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) })).json(), { name: 'Tuesday Night Text Fits Americano', format: 'americano', venueSlug: 'auckland-takapuna', date: today, courtIds: ['tak-1', 'tak-2'], pointsToWin: 24, totalRounds: 3,
  settings: { scoring: 'both', live: true, roundMinutes: 15 }, playerIds: [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hugo Tate'] })
await o.page.evaluate(async id => fetch('/api/tournaments/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tournamentId: id }) }), t.id); await o.ctx.close()
const T = t.id
const ROUTES = {
  guest: ['/', '/auth/login', '/auth/login?with=email', '/auth/signup', '/auth/forgot-password', '/club', '/club/login', '/club/calculator', '/contact', '/privacy', '/terms', '/refunds', '/club-terms', '/delete-account', '/c/auckland-takapuna', '/c/auckland-albany', `/t/${T}`, `/g/${B}`, '/gift/redeem', '/nothing-here'],
  alice: ['/play', '/home', '/book', '/mybookings', `/mybookings?open=${B}`, '/chat', `/chat/${B}`, `/rain/${B}`, '/find-a-game', '/tournaments', `/tournaments/${T}`, `/tournaments/${T}/live`, '/leagues', '/ladders', '/players', `/players/${PEOPLE.alice.id}`, `/players/${PEOPLE.ben.id}`, '/record-match', '/record-match?hand=1', '/gift', '/lessons', '/membership'],
  desk: ['/start', '/admin/today', '/admin', '/players', '/admin/setup', '/admin/team', '/tournaments', '/tournaments/new', '/leagues/new', '/ladders/new'],
  owner: ['/start', '/admin/today', '/admin', '/admin/money', '/admin/numbers', '/admin/suggestions', '/admin/report', '/admin/fees', '/admin/setup', '/admin/setup?open=budget', '/admin/setup?open=club-tv', '/admin/team', '/admin/starter', '/admin/clubs', '/admin/clubs/add', '/players', '/players/import', '/platform', '/platform/numbers', '/platform/launch'],
}
const cutOff = () => {
  const out = [], W = innerWidth, seen = new Set()
  const swipes = e => { for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1 && p !== document.body && p.tagName !== 'MAIN') return true; return false }
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n
  while ((n = w.nextNode())) {
    const text = n.textContent.trim(), e = n.parentElement; if (!text || !e || /^(SCRIPT|STYLE|OPTION|TITLE|NOSCRIPT)$/.test(e.tagName) || e.closest('svg, [aria-hidden=true], .sr-only, iframe')) continue
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.opacity === '0') continue
    const r = document.createRange(); r.selectNodeContents(n); const q = [...r.getClientRects()].filter(x => x.width > 1 && x.height > 1); if (!q.length) continue
    if (/\\u[0-9a-f]{4}|\bundefined\b|\bNaN\b|\[object /.test(text) && !seen.has(text)) { seen.add(text); out.push(`"${text.slice(0, 40)}" shows code instead of words`) }
    const L = Math.min(...q.map(x => x.left)), R = Math.max(...q.map(x => x.right)); let ell = false, bad = null
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      const c = getComputedStyle(p), box = p.getBoundingClientRect(); if (c.textOverflow === 'ellipsis' || c.webkitLineClamp !== 'none') {
        ell = true // a long name in a list may end in "…"; a title may not
        if (parseFloat(cs.fontSize) >= 18 && p.scrollWidth > p.clientWidth + 1 && !seen.has(text)) { seen.add(text); out.push(`"${text.slice(0, 32)}" is a title cut off with …`) }
        break
      }
      if (box.width < 3 || box.height < 3) { ell = true; break } // hidden, for screen readers
      const drawn = c.overflowX === 'hidden' || c.borderTopWidth !== '0px' || (c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.backgroundColor !== 'transparent') || c.backgroundImage !== 'none'
      if (drawn && !bad && p.tagName !== 'MAIN' && (R > box.right + 1 || L < box.left - 1)) bad = `out of its box by ${Math.round(Math.max(R - box.right, box.left - L))}px`
      if (c.position === 'fixed') break
    }
    if (ell || swipes(e)) continue
    if (R > W + 1 || L < -1) bad = `off the screen by ${Math.round(Math.max(R - W, -L))}px`
    if (bad && !seen.has(text)) { seen.add(text); out.push(`"${text.slice(0, 32)}" ${bad}`) }
  }
  return out.slice(0, 5)
}
let pages = 0; const bad = []
await Promise.all(Object.entries(ROUTES).map(async ([who, paths]) => {
  const { page } = await open(b, who === 'guest' ? null : who, { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true })
  for (const path of paths) {
    await page.goto(BASE + path, { waitUntil: 'load' }).catch(() => {}); await page.waitForTimeout(700)
    // A page that moves you on while it is being read is read again.
    for (const width of [375, 320]) { await page.setViewportSize({ width, height: 667 }); await page.waitForTimeout(150); const f = await page.evaluate(cutOff).catch(async () => { await page.waitForLoadState('load').catch(() => {}); await page.waitForTimeout(1200); return page.evaluate(cutOff) }).catch(e => [String(e).slice(0, 80)]); pages++; if (f.length) bad.push(`${who} ${path.replace(/[0-9a-f-]{36}/, 'ID')} at ${width}: ${f.join('; ')}`) }
    await page.setViewportSize({ width: 375, height: 667 })
  }
}))
for (const x of bad.sort()) ok('Words fit', false, x)
ok(`No words cut off on ${pages / 2} pages, at 375 and 320 wide`, bad.length === 0)
sql(`delete from tournaments where id = '${T}'`)
await done(b)
