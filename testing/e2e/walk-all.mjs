// Every page, as each kind of person: it loads, nothing breaks, and on a phone nothing scrolls sideways.
import { execSync } from 'node:child_process'
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
const b = await chromium.launch()
const PAGES = {
  cara: ['/home', '/book', '/book?club=auckland-takapuna', '/mybookings', '/find-a-game', '/players', `/players/${PEOPLE.alice.id}`, '/tournaments', '/ladders', '/membership', '/record-match'],
  owner: ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/admin?tab=analytics', '/admin?tab=reports', '/admin/courts', '/admin/setup', '/admin/team', '/players?seg=members', '/tournaments/new', '/ladders/new', '/platform'],
  desk: ['/admin/today', '/admin?tab=board', '/admin?tab=bookings', '/players'],
  null: ['/', '/c/auckland-takapuna', '/auth/login', '/auth/signup', '/auth/forgot-password', '/terms', '/privacy', '/refunds', '/contact', '/club-terms'],
}
for (const [who, paths] of Object.entries(PAGES)) {
  for (const phone of [false, true]) {
    const s = await open(b, who === 'null' ? null : who, phone ? devices['iPhone 13'] : {})
    for (const path of paths) {
      const v = await visit(s.page, path)
      ok(`${who === 'null' ? 'signed out' : who} ${phone ? 'phone' : 'PC'} ${path}`, v.status < 400 && !v.broken && (!phone || !v.wide), `status ${v.status}${v.broken ? ', error screen' : ''}${phone && v.wide ? ', scrolls sideways' : ''}`)
    }
    ok(`${who === 'null' ? 'signed out' : who} ${phone ? 'phone' : 'PC'}: no page errors`, s.errors.length === 0, s.errors.slice(0, 2).join(' | '))
    await s.ctx.close()
  }
}
// A manager whose investor turned the money off: the money tabs send them back to Today.
const money = on => execSync(`psql -h /tmp -p 5434 -U postgres -d padel -tAqc "update profiles set sees_money = ${on} where email = 'desk@test.nz'"`)
money(false)
const d = await open(b, 'desk')
for (const tab of ['analytics', 'reports']) { 
  const raw = await d.page.request.get(BASE + `/admin?tab=${tab}`, { maxRedirects: 0 }), sent = await raw.text() // exactly what the server sends
  await d.page.goto(BASE + `/admin?tab=${tab}`, { waitUntil: 'domcontentloaded' })
  await d.page.waitForURL(u => /\/admin\/today/.test(String(u)), { timeout: 15000 }).catch(() => {}) // the server says no at once; the address follows a moment later
  ok(`front desk sent away from ${tab}`, /\/admin\/today/.test(d.page.url()), d.page.url()); ok(`…and no money was sent with ${tab}`, (raw.status() >= 300 || sent.length > 500) && !/Revenue|Takings/.test(sent), `${raw.status()} ${sent.length}`) }
money(true)
await done(b)
