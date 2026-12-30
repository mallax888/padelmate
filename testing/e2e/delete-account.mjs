// Delete my account: the public page explains it; a player with an upcoming game is asked to cancel first; typing
// DELETE closes the login for good, removes their details, keeps bare booking records as "Deleted player", and takes
// them off Players and search. Club team accounts can't delete themselves here.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const EMAIL = 'leaving-player@test.nz', NOTE = 'delete-test'
const clean = () => sql(`delete from bookings where notes = '${NOTE}'; delete from public.profiles where id in (select id from auth.users where email = '${EMAIL}' or email like 'deleted-%@deleted.padeltech.invalid'); delete from auth.users where email = '${EMAIL}' or email like 'deleted-%@deleted.padeltech.invalid'`)
clean()
// A player with a profile, a phone, a past game and a future one.
const id = sql(`insert into auth.users (email, encrypted_password, raw_user_meta_data) values ('${EMAIL}', 'pw12345678', '{"full_name":"Lea Ving"}'::jsonb) returning id`).split('\n')[0]
sql(`update profiles set full_name = 'Lea Ving', nickname = 'Lea', email = '${EMAIL}', phone = '+64215550199', onboarding_completed = true, home_venue_slug = 'auckland-takapuna', role = 'member' where id = '${id}'`)
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name desc limit 1`)
sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values
  ('${id}', '${court}', (now() at time zone 'Pacific/Auckland')::date - 10, '05:00', '06:00', 60, 'confirmed', 60, 'card', '${NOTE}'),
  ('${id}', '${court}', (now() at time zone 'Pacific/Auckland')::date + 5, '05:00', '06:00', 60, 'confirmed', 60, 'card', '${NOTE}')`)
sql(`insert into notifications (user_id, type, message) values ('${id}', 'test', 'hello')`)

const b = await chromium.launch()
const anon = await open(b, null, { viewport: { width: 390, height: 844 } })
await visit(anon.page, '/delete-account')
const pub = await anon.page.locator('main').innerText()
ok('Anyone can read the Delete your account page', /What happens/.test(pub) && /Deleted player/.test(pub) && /Log in/.test(pub))

const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage()
const errors = []; p.on('pageerror', e => errors.push(String(e)))
await p.goto(`${BASE}/auth/login?with=email`); await p.fill('#login-email', EMAIL); await p.fill('input[type=password]', 'pw12345678'); await p.click('button[type=submit]')
await p.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 })
await visit(p, `/players/${id}`)
ok('Own profile: a Delete my account link', await p.locator('[data-testid=delete-account-link]').count() === 1)
ok('…in Your account, the last thing on the page, under Sign out', await p.evaluate(() => { const a = document.querySelector('[data-testid=your-account]'), d = document.querySelector('[data-testid=your-details]'), t = e => e.getBoundingClientRect().top; return !!(a && d) && t(a) > t(d) && a.parentElement.lastElementChild === a && t(a.querySelector('[data-testid=profile-sign-out]')) < t(a.querySelector('[data-testid=delete-account-link]')) }))
await visit(p, '/delete-account')
await p.locator('[data-testid=delete-blocked], [data-testid=delete-form]').first().waitFor({ timeout: 8000 })
ok('An upcoming game: asked to cancel it first', /1 upcoming game/.test(await p.locator('[data-testid=delete-blocked]').innerText().catch(() => '')))
sql(`update bookings set status = 'cancelled' where notes = '${NOTE}' and date > (now() at time zone 'Pacific/Auckland')::date`)
await visit(p, '/delete-account')
await p.locator('[data-testid=delete-form]').waitFor({ timeout: 8000 }).catch(() => {})
ok('The button stays off until DELETE is typed', await p.locator('[data-testid=delete-go]').isDisabled())
await p.locator('[data-testid=delete-go]').click({ force: true })
ok('…and a tap on it says to type DELETE (nothing is deleted)', await p.locator('[role=status]').filter({ hasText: /Type DELETE/ }).first().waitFor({ timeout: 4000 }).then(() => true).catch(() => false))
await p.fill('[data-testid=delete-confirm]', 'delete')
await p.locator('[data-testid=delete-go]').click()
await p.locator('[data-testid=delete-done]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Deleted: says so', await p.locator('[data-testid=delete-done]').count() === 1)
const prof = sql(`select full_name || '|' || coalesce(nickname,'-') || '|' || coalesce(email,'-') || '|' || coalesce(phone,'-') || '|' || coalesce(home_venue_slug,'-') || '|' || (deleted_at is not null) from profiles where id = '${id}'`)
ok('Their details are gone, marked deleted', prof === 'Deleted player|-|-|-|-|true', prof)
ok('Their login is closed (email changed, old password no longer works)', sql(`select count(*) from auth.users where email = '${EMAIL}'`) === '0')
ok('Past booking kept without their name', sql(`select count(*) from bookings where notes = '${NOTE}' and user_id = '${id}'`) === '2')
ok('Notifications cleared', sql(`select count(*) from notifications where user_id = '${id}'`) === '0')
const again = await b.newContext(); const ap = await again.newPage()
await ap.goto(`${BASE}/auth/login?with=email`); await ap.fill('#login-email', EMAIL); await ap.fill('input[type=password]', 'pw12345678'); await ap.click('button[type=submit]'); await ap.waitForTimeout(2500)
ok('Signing in again with the old details fails', new URL(ap.url()).pathname.startsWith('/auth'), ap.url())

const al = await open(b, 'alice', { viewport: { width: 390, height: 844 } })
await visit(al.page, '/players')
ok('Gone from Players', !/Deleted player|Lea/.test(await al.page.locator('[data-testid=players-list]').innerText()))
const found = await al.page.evaluate(async () => (await (await fetch('/api/players/search?q=Deleted')).json()).players?.length ?? -1)
ok('Gone from player search', found === 0, String(found))
await visit(al.page, `/players/${id}`)
await al.page.getByText(/not found|couldn.t find/i).first().waitFor({ timeout: 15000 }).catch(() => {}) // the page may still be on its loading screen when the machine is busy
const gonePage = await al.page.locator('body').innerText()
ok('Their profile page is gone', /not found|couldn.t find/i.test(gonePage), `${al.page.url()} showed: ${gonePage.replace(/\s+/g, ' ').slice(0, 400)}`)

const d = await open(b, 'desk')
const desk = await d.page.evaluate(async () => (await (await fetch('/api/account/delete')).json()))
ok('A club team account is told PadelTech closes it', desk.ok === false && desk.reason === 'team', JSON.stringify(desk))
ok('No page errors', errors.length === 0 && anon.errors.length === 0 && al.errors.length === 0, [...errors, ...anon.errors, ...al.errors].join(' | '))
clean()
await done(b)
