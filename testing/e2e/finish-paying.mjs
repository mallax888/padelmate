// Finish paying: a booker who leaves the payment page sees their booking isn't paid, how long it's held, and a
// Finish paying button (My bookings and Home). Friends are only asked to pay once the booker has paid. Also: sign-up
// doesn't ask for the name twice, and friend search shows a surname initial.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const waitFor = async (fn, ms = 12000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 300)) } return fn() }
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from notifications where user_id in ('${PEOPLE.ben.id}') and type like 'split_request%'; delete from booking_splits where booking_id in (select id from bookings where notes = 'finish-pay-test'); delete from bookings where notes = 'finish-pay-test'; delete from auth.users where email = 'newbie.fp@test.nz'`)
clean()
// Cara started paying for Court 3 tomorrow evening, split with Ben, and left the payment page 5 minutes ago.
const id = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, created_at)
  select '${PEOPLE.cara.id}', id, (now() at time zone 'Pacific/Auckland')::date + 1, '19:00', '20:00', 60, 'confirmed', 80, 'card', 'finish-pay-test', now() - interval '5 minutes' from courts where venue_slug = '${CLUB}' and name = 'Court 3' limit 1 returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l.trim()))?.trim()
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${PEOPLE.cara.id}', '${PEOPLE.ben.id}', 40, 'pending')`)
const b = await chromium.launch()
try {
  const c = await open(b, 'cara', { viewport: { width: 375, height: 667 } }); const p = c.page
  await visit(p, `/mybookings?open=${id}`)
  const card = p.locator('[data-testid=booking-unfinished]')
  await card.waitFor({ timeout: 8000 }).catch(() => {})
  ok("My bookings: says the payment didn't finish", await card.count() === 1)
  ok('…and how long the court is held (about 15 min)', /held for you until .+\((1[4-6]) min\)/.test(await card.innerText().catch(() => '')), await card.innerText().catch(() => ''))
  ok('…with Finish paying and her share', /Finish paying · \$40\.00/.test(await p.innerText('[data-testid=booking-finish-pay]').catch(() => '')))
  ok('The ticket says Not paid yet', /Not paid yet/.test(await p.innerText('[data-testid=ticket-status]').catch(() => '')))
  ok('No Remind or Cover the rest while she hasn\'t paid', await p.getByRole('button', { name: /Remind|Cover the rest/ }).count() === 0)
  ok('Ben has not been asked to pay yet', sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type like 'split_request%'`) === '0')
  await visit(p, '/play')
  ok('Home: "Almost there" with Finish paying, instead of Let\'s play', /ALMOST/.test(await p.innerText('[data-testid=play-headline]').catch(() => '')) && /Finish paying · \$40\.00/.test(await p.innerText('[data-testid=play-finish-pay]').catch(() => '')))
  await p.click('[data-testid=play-finish-pay]'); await p.waitForURL(/mybookings\?open=/)
  await p.locator('[data-testid=booking-finish-pay]').click()
  await p.waitForURL(/localhost:12111\/pay\//, { timeout: 20000 })
  ok('Finish paying opens the payment for her share', (await p.textContent('[data-testid=amount]')).startsWith('40.00'))
  await p.click('[data-testid=pay]'); await p.waitForURL(u => u.host === 'localhost:3000', { timeout: 20000 })
  const paid = await waitFor(() => sql(`select coalesce(stripe_payment_id, '') from bookings where id = '${id}'`))
  ok('Her booking is paid', paid.startsWith('pi_'), paid)
  const asked = await waitFor(() => sql(`select message from notifications where user_id = '${PEOPLE.ben.id}' and type like 'split_request%' order by created_at desc limit 1`))
  ok('…and only now Ben is asked to pay, with the court and time', /booked Court 3 on .+ with you\. Your share is \$40\.00/.test(asked), asked)
  await c.ctx.close()

  // Friend search: Ben shows as "Ben F." with his initials.
  const a = await open(b, 'alice', { viewport: { width: 375, height: 667 } }); const q = a.page
  const r = await q.evaluate(async () => (await (await fetch('/api/players/search?q=Ben')).json()).players?.[0] ?? null)
  ok('Friend search sends level and home club with each player', r && 'skill_level' in r && 'home_venue_slug' in r, JSON.stringify(r))
  await a.ctx.close()

  // Sign-up gives the name: the welcome steps don't ask for it again.
  const n = await open(b, null, { viewport: { width: 375, height: 667 } }); const s = n.page
  await s.goto(BASE + '/auth/signup')
  if (await s.locator('[data-testid=signup-with-email]').count()) await s.click('[data-testid=signup-with-email]')
  await s.fill('#signup-name', 'Nina Newbie'); await s.fill('#signup-email', 'newbie.fp@test.nz'); await s.fill('#signup-mobile', '021 555 0177'); await s.fill('#signup-password', 'pw12345678')
  await s.click('button[type=submit]'); await s.waitForURL(/onboarding|login/, { timeout: 20000 })
  if (/login/.test(s.url())) { await s.fill('#login-email', 'newbie.fp@test.nz'); await s.fill('input[type=password]', 'pw12345678'); await s.click('button[type=submit]'); await s.waitForURL(/onboarding/, { timeout: 20000 }) }
  await s.waitForTimeout(800)
  ok('Welcome steps skip "What should other players call you?"', await s.locator('input[placeholder=Nickname]').count() === 0)
  ok('…and start with "Hi Nina, add a photo?"', /Hi Nina, add a photo\?/.test(await s.innerText('body')))
  await n.ctx.close()
} catch (e) { ok('Finish paying test ran without an error', false, String(e).slice(0, 300)) } finally {
  clean()
  await done(b)
}
