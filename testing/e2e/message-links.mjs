// Every link the app sends (phone alerts, emails, texts, WhatsApp messages) opens the page it's for, whoever taps it:
// someone logged out (log in, then straight there), a player, a manager in Manager view and an owner in Investor
// view (switched to Player view for player pages, with a note), and nobody is left on a "switch view" card.
import { chromium, devices, open, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const one = q => sql(q).split('\n').find(l => l.trim()) ?? ''
const booking = one(`select id from bookings where user_id = '${PEOPLE.alice.id}' and status <> 'cancelled' order by date desc limit 1`)
const league = one(`select id from leagues limit 1`)
const tourney = one(`select id from tournaments limit 1`)
// Pages people are sent to, and what should be on screen when they arrive.
const PLAYER = [['/mybookings', /My bookings/i], ['/home', /Good (morning|afternoon|evening)|Book a court/i], ['/book', /Book a court/], ['/book?offer=1', /Book a court/],
  ['/find-a-game', /up for a game|Open games/], ['/membership', /Membership|plan/i], ['/gift', /gift/i]]
const ANY = [...(booking ? [[`/chat/${booking}`, /Running 5 late|not in this game yet/i], [`/g/${booking}`, /My bookings|Opening your game/i], [`/rain/${booking}`, /rain|weather|option|game|booking/i]] : []),
  ...(league ? [[`/leagues/${league}`, /league/i]] : []), ...(tourney ? [[`/tournaments/${tourney}`, /tournament|round|sign|matches played|leaderboard/i]] : [])]
const CLUB = [['/admin/today', /Today|court-hours|Good (morning|afternoon|evening)/i], ['/admin/setup', /Settings|Opening hours|Courts/]]
const b = await chromium.launch()
const stuck = page => page.locator('[data-testid=player-page-notice]').count().then(n => n > 0)
const path = page => { const u = new URL(page.url()); return u.pathname + u.search }

// Logged out: log in, then land on the page the link was for.
for (const [to, re] of [['/mybookings', /My bookings/i], [`/chat/${booking}`, /Running 5 late/i]]) {
  if (to.endsWith('/')) continue
  const ctx = await b.newContext(devices['iPhone SE']); const p = await ctx.newPage()
  await p.goto(BASE + to, { waitUntil: 'networkidle' })
  ok(`Logged out ${to}: asked to log in, with the way back kept`, /\/auth\/login/.test(p.url()) && new URL(p.url()).searchParams.get('next') === to, p.url())
  await p.goto(`${BASE}/auth/login?with=email&next=${encodeURIComponent(to)}`); await p.fill('#login-email', PEOPLE.alice.email); await p.fill('input[type=password]', 'pw12345678')
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 }); await p.waitForLoadState('networkidle')
  ok(`…after logging in, straight to ${to}`, path(p).startsWith(to) && re.test(await p.locator('body').innerText()), p.url())
  await ctx.close()
}

for (const who of ['alice', 'desk', 'owner']) {
  // Rain alerts only go to the person who booked (alice), so only she opens that one.
  for (const [to, re] of [...PLAYER, ...ANY.filter(([x]) => who === 'alice' || !x.startsWith('/rain/')), ...(who === 'alice' ? [] : CLUB)]) {
    const s = await open(b, who, devices['iPhone SE']); const p = s.page
    if (who !== 'alice') await s.ctx.addCookies([{ name: 'pc_view', value: who === 'owner' ? 'owner' : 'manager', url: BASE }])
    await p.goto(BASE + to, { waitUntil: 'networkidle' }); await p.waitForTimeout(400)
    const body = await p.locator('body').innerText()
    const arrived = path(p).split('?')[0] === to.split('?')[0] || (to.startsWith('/g/') && path(p).startsWith('/mybookings'))
    ok(`${who} ${to}: opens the page`, arrived && !(await stuck(p)) && re.test(body) && !/Something went wrong|404|could not be found/i.test(body), `${p.url()} | ${body.replace(/\s+/g, ' ').slice(0, 90)}`)
    if (who !== 'alice' && PLAYER.some(([x]) => x === to)) {
      const note = await p.locator('[role=status]').filter({ hasText: /Switched to Player view/ }).count()
      ok(`…${who} is told they were switched to Player view`, note > 0)
    }
    await s.ctx.close()
  }
}
await done(b)
