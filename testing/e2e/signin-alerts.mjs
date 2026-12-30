// Signing up, logging in and phone alerts when it isn't simple: links that have run out, an email that already has an account,
// a page you were opening, two people sharing a phone, and logging out.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import vm from 'node:vm'
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
const psql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), R = 'set session_replication_role = replica;'
const { owner, alice, ben, cara } = PEOPLE, E = 'https://push.test/one-phone', NEW = 'new.zed@sa-test.nz', T = `(now() at time zone 'Pacific/Auckland')::date`
const clean = () => psql(`${R} delete from push_subscriptions where endpoint like 'https://push.test/%'; delete from native_push_tokens where token like 'sa-test%'; delete from notifications where message like 'SA %'; delete from tournament_entries where tournament_id in (select id from tournaments where name = 'SA Cup'); delete from tournaments where name = 'SA Cup'; delete from profiles where email = '${NEW}'; delete from auth.users where email = '${NEW}'; update profiles set onboarding_completed = true where id = '${cara.id}'`)
clean()
const b = await chromium.launch(), SE = { viewport: { width: 375, height: 667 } }
const fresh = async (init) => { const c = await b.newContext(SE); if (init) await c.addInitScript(init); const p = await c.newPage(); p.setDefaultTimeout(8000); return p }
const go = async (p, path) => { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(300) }
const text = p => p.locator('body').innerText(), at = p => { const u = new URL(p.url()); return u.pathname + u.search }
const login = async (p, who, q = '?with=email') => { await go(p, `/auth/login${q}`); await p.fill('#login-email', PEOPLE[who].email); await p.fill('#login-password', 'pw12345678'); await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 15000 }); await p.waitForLoadState('networkidle') }
const seen = async (p, re, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (re.test(await text(p).catch(() => ''))) return true; await p.waitForTimeout(150) } return false }

// ── Links
const cb = async q => { const r = await fetch(`${BASE}/auth/callback${q}`, { redirect: 'manual' }); return r.headers.get('location') ?? '' }
const off = await Promise.all(['/%09/evil.example', '/%0A/evil.example', '//evil.example', '/%5Cevil.example'].map(n => cb(`?next=${n}`)))
ok('A log in link can never send someone to another website', off.every(l => new URL(l, BASE).host === new URL(BASE).host), off.join(' | '))
const p1 = await fresh()
await go(p1, '/auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
ok('A sign-up link that has run out says so', /auth\/login/.test(at(p1)) && await seen(p1, /link (has )?(run out|expired)/i), at(p1))
await go(p1, '/auth/callback?code=opened-somewhere-else')
ok('A sign-up link opened in another browser says what to do: log in', /auth\/login/.test(at(p1)) && await seen(p1, /log in/i) && /email.*confirmed|confirmed/i.test(await text(p1)), at(p1))
await login(p1, 'alice')
await go(p1, '/auth/reset-password?error=access_denied&error_code=otp_expired')
ok('A password link that has run out says so straight away, even when someone is logged in', await seen(p1, /This link didn.t work/, 2000) && !await p1.locator('#new-password').count())
await go(p1, '/auth/reset-password')
ok('Setting a new password shows whose it is', await seen(p1, /alice@test\.nz/, 3000))
await go(p1, '/auth/login?next=/mybookings')
ok('Someone already logged in isn’t asked to log in again', at(p1) === '/mybookings', at(p1))

// ── The page you were opening
const p2 = await fresh()
await go(p2, '/find-a-game/match/a0000000-0000-0000-0000-00000000abcd')
ok('A link to a game is kept while you log in', new URL(p2.url()).searchParams.get('next') === '/find-a-game/match/a0000000-0000-0000-0000-00000000abcd', at(p2))
psql(`${R} update profiles set onboarding_completed = false where id = '${cara.id}'`)
await login(p2, 'cara', '?with=email&next=/tournaments')
ok('…and through the welcome steps for someone new', at(p2) === '/onboarding?next=%2Ftournaments', at(p2)); psql(`${R} update profiles set onboarding_completed = true where id = '${cara.id}'`)

// ── Words, not computer talk
const p3 = await fresh()
await go(p3, '/auth/login?with=email'); await p3.fill('#login-email', 'alice@test.nz'); await p3.fill('#login-password', 'wrong-password'); await p3.click('button[type=submit]')
ok('A wrong password: plain words', await seen(p3, /don.t match/i), (await text(p3)).slice(-200))
await p3.route('**/auth/v1/token**', r => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'email_not_confirmed', error_code: 'email_not_confirmed', msg: 'Email not confirmed' }) }))
let resent = 0; await p3.route('**/auth/v1/resend**', r => { resent++; return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }) })
await p3.click('button[type=submit]')
ok('Email not confirmed yet: says so and can send the link again', await seen(p3, /confirm your email/i) && await p3.locator('[data-testid=resend-confirm]').count() === 1)
if (await p3.locator('[data-testid=resend-confirm]').count()) { await p3.click('[data-testid=resend-confirm]'); await p3.waitForTimeout(600) }
ok('…which sends it', resent === 1, String(resent))
await p3.unroute('**/auth/v1/token**'); await p3.route('**/auth/v1/token**', r => r.abort()); await p3.click('button[type=submit]')
ok('No connection: plain words', await seen(p3, /check your connection/i), (await text(p3)).slice(-200))

// ── Signing up
const p4 = await fresh(), fill = async (email, mobile) => { await go(p4, '/auth/signup?with=email'); await p4.fill('#signup-name', 'Zed New'); await p4.fill('#signup-email', email); await p4.fill('#signup-mobile', mobile); await p4.fill('#signup-password', 'pw12345678'); await p4.click('button[type=submit]') }
await p4.route('**/auth/v1/signup**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'a0000000-0000-0000-0000-0000000000aa', aud: 'authenticated', role: '', email: 'alice@test.nz', identities: [], user_metadata: {}, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' }) }))
await fill('alice@test.nz', '021 123 4567')
ok('Signing up with an email that already has an account says so (no email is coming)', await seen(p4, /already have an account/i, 3000) && !/check=email/.test(at(p4)), at(p4))
await p4.unroute('**/auth/v1/signup**'); await fill('alice@test.nz', '021 123 4567')
ok('…the same when emails aren’t being confirmed', await seen(p4, /already have an account/i, 3000), (await text(p4)).slice(-200))
await fill(NEW, '082 123 4567'); await p4.waitForURL(/onboarding/, { timeout: 8000 }).catch(() => {})
ok('A South African mobile typed the usual way is fine', /onboarding/.test(at(p4)) && psql(`select raw_user_meta_data->>'phone' from auth.users where email = '${NEW}'`) === '+27821234567', at(p4))

// ── Logging out, and two people on one phone
const phone = `Object.defineProperty(window, '__off', { value: 0, writable: true }); if (window.PushManager) PushManager.prototype.getSubscription = async () => ({ endpoint: '${E}', toJSON: () => ({ endpoint: '${E}', keys: { p256dh: 'k', auth: 'a' } }), unsubscribe: async () => true }); try { Object.defineProperty(Notification, 'permission', { get: () => 'granted' }) } catch {}`
const whose = () => psql(`select user_id from push_subscriptions where endpoint = '${E}'`), until = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
psql(`${R} insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${alice.id}', '${E}', 'k', 'a')`)
const p5 = await fresh(phone), outs = []; p5.on('request', r => { if (r.url().includes('/auth/v1/logout')) outs.push(r.url()) })
await login(p5, 'alice'); await p5.setViewportSize({ width: 1280, height: 900 }); await go(p5, '/home')
await p5.getByText(/^(Log|Sign) out$/).last().click().catch(async () => { await p5.locator('[data-testid=account-menu], [aria-label*="ccount"]').first().click(); await p5.getByText(/^(Log|Sign) out$/).last().click() })
await p5.waitForURL(/auth\/login/, { timeout: 8000 }).catch(() => {})
ok('Logging out on one device leaves your other devices logged in', outs.length > 0 && outs.every(u => /scope=local/.test(u)), outs.join(' | ') + at(p5))
ok('…and your alerts stop coming to that device', whose() === '', whose())
await login(p5, 'ben')
ok('The next person who logs in on that phone gets their own alerts', await until(() => whose() === ben.id), whose())
psql(`${R} update push_subscriptions set user_id = '${alice.id}' where endpoint = '${E}'`)
const st = await p5.evaluate(async e => (await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: e, keys: { p256dh: 'k', auth: 'a' } }) })).status, E)
ok('…even if the one before never logged out', st === 200 && whose() === ben.id, `${st} ${whose()}`)
const p6 = await fresh(); outs.length = 0; p6.on('request', r => { if (r.url().includes('/auth/v1/logout')) outs.push(r.url()) })
await go(p6, '/club/login'); await p6.fill('#club-email', 'ben@test.nz'); await p6.fill('#club-password', 'pw12345678'); await p6.click('button[type=submit]'); await seen(p6, /player account/i)
ok('A player at the club log in isn’t logged out of their own phone', outs.length === 1 && /scope=local/.test(outs[0]), outs.join())

// ── Tapping an alert
const tap = async (url, open) => { const log = [], on = {}, self = { addEventListener: (k, f) => { on[k] = f }, registration: { showNotification: async () => {} }, location: { origin: BASE } }
  const clients = { matchAll: async () => open.map(u => ({ url: BASE + u, focus: async () => log.push(`focus ${u}`), navigate: async v => { log.push(`go ${v}`); return { focus: async () => log.push(`focus ${u}`) } } })), openWindow: async u => log.push(`open ${u}`) }
  vm.runInNewContext(fs.readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8'), { self, clients, URL }); let w; on.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: x => { w = x } }); await w; return log.join(', ') }
const t1 = await tap('/book', ['/book?club=wellington']), t2 = await tap('/mybookings?open=1', ['/mybookings?open=1']), t3 = await tap('/', ['/mybookings'])
ok('Tapping an alert opens its page, not whichever one happens to be open', /open|go/.test(t1) && /open|go/.test(t3), `${t1} | ${t3}`)
ok('…and shows it fresh when it is already open', /go .*mybookings\?open=1/.test(t2) && /focus/.test(t2), t2)
psql(`insert into notifications (user_id, type, message) values ('${owner.id}', 'price_change', 'SA price'), ('${owner.id}', 'team_change', 'SA team'), ('${alice.id}', 'photo_removed', 'SA photo'), ('${alice.id}', 'membership_given', 'SA plan'), ('${alice.id}', 'booking_rescheduled:/mybookings', 'SA moved')`)
const lands = async (who, msg) => { const { page } = who; await visit(page, '/home'); await page.click('[data-testid=sidebar-bell] button'); await page.locator('[data-testid=notif-row]', { hasText: msg }).first().click(); await page.waitForTimeout(1800); return new URL(page.url()).pathname }
const [oo, aa] = await Promise.all([open(b, 'owner'), open(b, 'alice')])
const [[l1, l2], [l3, l4, games]] = await Promise.all([(async () => [await lands(oo, 'SA price'), await lands(oo, 'SA team')])(), (async () => { const x = [await lands(aa, 'SA photo'), await lands(aa, 'SA plan')]; await visit(aa.page, '/home'); await aa.page.click('[data-testid=sidebar-bell] button'); await aa.page.click('[data-testid=notif-filter-games]'); return [...x, await aa.page.locator('[data-testid=notif-row]', { hasText: 'SA moved' }).count()] })()])
ok('A price or team note opens Courts or Team, not Find a game', l1 === '/admin/setup' && l2 === '/admin/team', `${l1} ${l2}`)
ok('A photo note opens Home, a free plan opens Membership', l3 === '/home' && l4 === '/membership', `${l3} ${l4}`)
ok('A game that moved is under Games in the bell', games === 1, String(games))

// ── Closing an account
const cup = psql(`${R} insert into tournaments (name, venue_slug, date, format, organizer_id, court_ids) values ('SA Cup', 'auckland-takapuna', ${T} + 6, 'americano', '${owner.id}', array['tak-1']) returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
psql(`${R} insert into tournament_entries (tournament_id, user_id, status) values ('${cup}', '${cara.id}', 'paid')`)
const cc = await open(b, 'cara'), can = await cc.page.evaluate(async () => (await fetch('/api/account/delete')).json())
ok('An account can’t be deleted while it’s in a tournament still to come', can.ok === false && /SA Cup/.test(can.message), JSON.stringify(can))
clean(); await done(b)
