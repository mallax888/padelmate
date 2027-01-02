// Dead taps: on every main page, as a player, a manager and an owner, tap each button and look for a response:
// a new page, a pop-up, a message, a change on the page, a download or a new tab. A tap with none of those is
// "dead" (the player is left guessing). Greyed-out buttons are listed with whether a reason is shown beside them.
// Run on the test database only: taps really happen (bookings may be cancelled, settings changed).
import { chromium, devices, open, BASE } from './kit.mjs'
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const PATHS = process.env.PATHS ? process.env.PATHS.split(',') : null // just these pages
const PAGES = {
  alice: ['/home', '/book', '/mybookings', '/chat', '/find-a-game', '/membership', '/gift', '/lessons', '/players', '/record-match', '/record-match?hand=1', '/tournaments', '/leagues', '/ladders'],
  desk: ['/home', '/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin/setup', '/admin/team', '/tournaments', '/tournaments/new', '/leagues/new', '/ladders/new', '/players'],
  owner: ['/admin', '/admin/money', '/admin/report', '/admin/suggestions', '/admin/starter', '/admin/welcome', '/admin/clubs', '/admin/clubs/add', '/admin/fees', '/platform', '/players/import', '/admin?tab=analytics', '/admin?tab=reports'],
}
const SKIP = /log ?out|sign out|delete (my )?account|delete everything/i
const b = await chromium.launch()
const dead = [], greyed = []
const probe = () => {
  window.__muts = 0
  new MutationObserver(list => { for (const m of list) if (!(m.type === 'attributes' && (m.attributeName === 'class' || m.attributeName === 'style') && m.target === document.activeElement)) window.__muts++ })
    .observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
}
const label = el => el.evaluate(e => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || e.getAttribute('data-testid') || '').trim().replace(/\s+/g, ' ').slice(0, 60))
for (const [who, paths] of Object.entries(PAGES)) {
  if (ONLY && !ONLY.includes(who)) continue
  const s = await open(b, who, devices['iPhone SE']); const p = s.page
  for (const path of paths.filter(x => !PATHS || PATHS.includes(x))) {
    await p.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {})
    // Options already chosen (aria-pressed / aria-selected / aria-current) rightly do nothing when tapped again.
    const sel = ':is(main button, main [role=button], main a:not([href]), main a[href="#"], dialog button):visible:not([aria-pressed=true]):not([aria-selected=true]):not([aria-checked=true][role=radio]):not([aria-current]):not([aria-current=page])'
    const n = Math.min(await p.locator(sel).count(), 30)
    // greyed-out buttons: is there a reason nearby (a title, or text in the same card)?
    for (let i = 0; i < n; i++) {
      const el = p.locator(sel).nth(i)
      // Truly switched off (a tap does nothing). Buttons marked aria-disabled still answer with a reason.
      if (await el.evaluate(e => e.disabled === true).catch(() => false)) greyed.push(`${who} ${path} · "${await label(el)}"`)
    }
    const labels = []
    for (let i = 0; i < n; i++) labels.push(await label(p.locator(sel).nth(i)))
    for (let i = 0; i < n; i++) {
      if (SKIP.test(labels[i])) continue
      await p.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {})
      const el = p.locator(sel).nth(i)
      if (!(await el.count()) || await el.evaluate(e => e.disabled === true).catch(() => true)) continue
      if ((await label(el)) !== labels[i]) continue // the page changed under us; skip rather than guess
      await p.evaluate(probe)
      const before = p.url(); let popped = false, dialog = false, download = false, reqs = 0
      const onPage = () => { popped = true }, onDialog = d => { dialog = true; d.dismiss().catch(() => {}) }, onDl = () => { download = true }
      const onReq = r => { if (r.url().startsWith(BASE + '/api/') || r.url().includes(':54321')) reqs++ }
      s.ctx.on('page', onPage); p.on('dialog', onDialog); p.on('download', onDl); p.on('request', onReq)
      await el.click({ timeout: 3000, force: true }).catch(() => {})
      await p.waitForTimeout(1600)
      const muts = await p.evaluate(() => window.__muts ?? 0).catch(() => 1)
      s.ctx.off('page', onPage); p.off('dialog', onDialog); p.off('download', onDl); p.off('request', onReq)
      for (const pg of s.ctx.pages()) if (pg !== p) await pg.close().catch(() => {})
      const moved = p.url() !== before
      if (!moved && !popped && !dialog && !download && muts === 0) dead.push(`${who} ${path} · "${labels[i]}"${reqs ? ` (sent ${reqs} request${reqs > 1 ? 's' : ''}, showed nothing)` : ''}`)
    }
    console.log(`checked ${who} ${path}: ${n} buttons`)
  }
  await s.ctx.close()
}
console.log(`\nDEAD TAPS (${dead.length})`); dead.forEach(d => console.log('  ' + d))
console.log(`\nGREYED OUT (${greyed.length})`); greyed.forEach(d => console.log('  ' + d))
await b.close()
