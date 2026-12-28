// Home for a player with no game booked (design B): their club with free slots left today and Book a court, Find a
// game and Tournaments tiles with live lines, and "How PadelTech works" only for someone who has never played.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
sql(`delete from tournaments where name = 'Home Tile Cup'`)
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
sql(`insert into tournaments (name, format, venue_slug, date, status, signup_open, max_players) values ('Home Tile Cup', 'americano', 'auckland-takapuna', '${day(6)}', 'draft', true, 8)`)
const b = await chromium.launch()
const EMAIL = `fresh.${Date.now()}@test.nz`
const ctx = await b.newContext({ ...devices['iPhone SE'] }); const p = await ctx.newPage(); const errors = []
p.on('pageerror', e => errors.push(String(e).slice(0, 200)))
await p.goto(`${BASE}/auth/signup?with=email`, { waitUntil: 'networkidle' })
await p.fill('#signup-name', 'Fresh Player'); await p.fill('#signup-email', EMAIL); await p.fill('#signup-mobile', '021 555 0199'); await p.fill('#signup-password', 'pw12345678')
await p.locator('button[type=submit]').click()
await p.waitForURL(u => /onboarding/.test(u.pathname), { timeout: 20000 })
for (let i = 0; i < 8 && /onboarding/.test(p.url()); i++) {
  // The photo step's main button now picks a photo; these runs skip it.
  if (await p.locator('[data-testid=onboarding-photo-skip]').count()) { await p.click('[data-testid=onboarding-photo-skip]'); await p.waitForTimeout(600); continue }
  const input = p.locator('input[type=text]:visible').first()
  if (await input.count()) await input.fill('Fresh').catch(() => {}); else await p.locator('main button:visible:not([data-testid=onboarding-next])').filter({ hasNotText: /^Back$/ }).nth(1).click().catch(() => {})
  await p.locator('[data-testid=onboarding-next]').click().catch(() => {}); await p.waitForTimeout(1200)
}
// (A player who skipped choosing a club sees "Find a court near you"; this one chose Takapuna.)
sql(`update profiles set home_venue_slug = 'auckland-takapuna' where id = (select id from auth.users where lower(email) = lower('${EMAIL}'))`)
await visit(p, '/home'); await p.waitForTimeout(800)
ok('New player: the new Home shows', await p.isVisible('[data-testid=no-game-home]'))
const club = (await p.innerText('[data-testid=no-game-club]')).trim(), line = (await p.innerText('[data-testid=no-game-line]')).trim()
ok('Their club, with free slots left today (or full / closed)', club === 'Pacific Padel Takapuna' && /^\d+ courts? · (\d+ free slots? left today|full for the rest of today|closed today, book for another day)$/.test(line), `${club} | ${line}`)
ok('Book a court goes to booking', await p.getAttribute('[data-testid=book-court]', 'href') === '/book')
ok('Find a game tile with a live line', /open games? fits? your level|Start one/.test(await p.innerText('[data-testid=tile-find-game]')) && await p.getAttribute('[data-testid=tile-find-game]', 'href') === '/find-a-game')
const tt = await p.innerText('[data-testid=tile-tournaments]')
ok('Tournaments tile names the next one taking entries, with spots', /Home Tile Cup · 8 spots left/.test(tt) && /\/tournaments\/[0-9a-f-]{36}$/.test(await p.getAttribute('[data-testid=tile-tournaments]', 'href')), tt.replace(/\s+/g, ' '))
ok('How PadelTech works shows for a brand-new player', await p.isVisible('[data-testid=how-it-works]'))
ok('iPhone SE: nothing scrolls sideways', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
ok('No page errors', errors.length === 0, errors.join(' | '))
await ctx.close()

// Someone who has played before (a past game, nothing booked now) doesn't get the beginner steps.
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' order by name limit 1`)
sql(`set session_replication_role = replica; delete from bookings where notes = 'home-test'; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, notes) values ('${PEOPLE.cara.id}', '${court}', '${day(-3)}', '08:00', '09:00', 60, 'confirmed', 80, 'home-test')`)
const c = await open(b, 'cara', devices['iPhone SE'])
const hasNext = Number(sql(`select count(*) from bookings where user_id = '${PEOPLE.cara.id}' and status = 'confirmed' and date >= (now() at time zone 'Pacific/Auckland')::date`)) > 0
await visit(c.page, '/home'); await c.page.waitForTimeout(600)
if (!hasNext) ok('A returning player with nothing booked: the new Home, without the beginner steps', await c.page.locator('[data-testid=how-it-works]').count() === 0 && await c.page.isVisible('[data-testid=no-game-home]'))
else ok('A player with a game booked keeps the normal ticket', await c.page.locator('[data-testid=no-game-home]').count() === 0)
sql(`delete from bookings where notes = 'home-test'`)
// Computer: one Book a court, not two.
const pc = await open(b, 'cara')
sql(`set session_replication_role = replica; delete from bookings where user_id = '${PEOPLE.cara.id}' and notes = 'home-test'`)
await visit(pc.page, '/home'); await pc.page.waitForTimeout(600)
if (await pc.page.isVisible('[data-testid=no-game-home]')) ok('Computer: Book a court shows once', await pc.page.locator('[data-testid=book-court]:visible').count() === 1)
sql(`delete from tournaments where name = 'Home Tile Cup'`)
await done(b)
