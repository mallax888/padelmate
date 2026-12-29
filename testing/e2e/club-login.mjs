// The club log in and the invite a new manager opens: the right people get in, everyone else is told why in plain words.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { chromium, open, visit, ok, done, BASE, PEOPLE } from './kit.mjs'
const CLUB = 'auckland-takapuna', EMAIL = 'mia@clublogin.test', token = randomBytes(24).toString('hex')
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const clean = () => sql(`delete from team_invites where email = '${EMAIL}'; delete from profiles where email = '${EMAIL}'; delete from auth.users where email = '${EMAIL}'`)
const b = await chromium.launch(), PHONE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
const logIn = async (p, email, pw) => { await p.fill('#club-email', email); await p.fill('#club-password', pw); await p.click('button[type=submit]') }
const inView = (p, sel) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }, sel)
try {
  clean()
  const g = await open(b, null, PHONE), p = g.page, v = await visit(p, '/club/login')
  ok('Phone: Club log in, with the button on screen without scrolling', await p.innerText('h1') === 'Club log in' && await inView(p, 'button[type=submit]') && !v.wide)
  ok('Ways on: player log in, and start a club', await p.locator('a[href="/auth/login"]').count() === 1 && await p.locator('[data-testid=start-club-card]').getAttribute('href') === '/club')
  await p.fill('#club-password', 'secret12'); await p.getByRole('button', { name: 'Show password' }).click()
  ok('The eye shows the password', await p.locator('#club-password').getAttribute('type') === 'text')
  await visit(p, '/club/login'); await logIn(p, PEOPLE.desk.email, 'not-the-password'); await p.waitForSelector('[data-testid=club-login-error]', { timeout: 10000 }).catch(() => {})
  const said = await p.innerText('[data-testid=club-login-error]').catch(() => ''); ok('A wrong password says so in plain words', /don't match/.test(said) && !/credentials/i.test(said), said)
  await logIn(p, PEOPLE.alice.email, 'pw12345678'); await p.waitForSelector('[data-testid=wrong-door]', { timeout: 10000 }).catch(() => {})
  ok('A player is told, with a link to their own log in', /player account/.test(await p.innerText('[data-testid=wrong-door]').catch(() => '')) && await p.locator('[data-testid=wrong-door] a[href="/auth/login"]').count() === 1 && await p.locator('[data-testid=club-login-error]').count() === 0)
  await p.goto(`${BASE}/admin/today`); ok('…and is not left logged in', /\/auth\/login/.test(p.url()), p.url())
  await visit(p, '/club/login'); await p.getByRole('link', { name: 'Forgot password?' }).click(); await p.waitForURL(/forgot-password/)
  await p.waitForFunction(() => document.querySelector('[data-testid=auth-back]')?.getAttribute('href') === '/club/login', null, { timeout: 5000 }).catch(() => {})
  ok('Forgot password goes back to the club log in', await p.locator('[data-testid=auth-back]').getAttribute('href') === '/club/login')
  await visit(p, '/club/login'); await logIn(p, ` ${PEOPLE.desk.email} `, 'pw12345678'); await p.waitForURL(u => !/login/.test(u.pathname), { timeout: 20000 }).catch(() => {})
  await visit(p, '/admin/today'); ok('A manager gets in', new URL(p.url()).pathname === '/admin/today', p.url())

  // Opening an invite.
  sql(`insert into team_invites (token_hash, email, role, managed_venue_slug, expires_at) values ('${createHash('sha256').update(token).digest('hex')}', '${EMAIL}', 'staff', '${CLUB}', now() + interval '2 days')`)
  const m = await open(b, null, PHONE), q = m.page, j = await visit(q, `/club/join/${token}`)
  ok('Invite: the club and the job, by name', await q.innerText('h1') === 'Welcome to PadelTech' && await q.innerText('[data-testid=join-where]') === 'Pacific Padel Takapuna' && await q.innerText('[data-testid=join-role]') === 'Manager' && !j.wide)
  ok('…their email is filled in and fixed, and there is one password box', await q.inputValue('#join-email') === EMAIL && !await q.locator('#join-email').isEditable() && await q.locator('input[type=password]').count() === 1)
  await q.fill('#join-name', 'Mia Manager'); await q.fill('#join-pw', 'short'); await q.click('button[type=submit]')
  ok('A short password is refused, and nothing is made', /8 characters/.test(await q.innerText('[data-testid=join-error]').catch(() => '')) && sql(`select count(*) from profiles where email = '${EMAIL}'`) === '0')
  await q.fill('#join-pw', 'pw12345678'); await q.click('button[type=submit]'); await q.waitForURL(u => !u.pathname.startsWith('/club/join'), { timeout: 20000 }).catch(() => {})
  ok('Open my club: a manager of that club, with their name', sql(`select role || '|' || managed_venue_slug || '|' || full_name from profiles where email = '${EMAIL}'`) === `staff|${CLUB}|Mia Manager`)
  await visit(q, '/admin/today'); ok('…already logged in, on the club side', new URL(q.url()).pathname === '/admin/today', q.url())
  const again = await open(b, null, { viewport: { width: 1280, height: 860 } }); await visit(again.page, `/club/join/${token}`)
  ok('The same link again: says it was used, with the log in one tap away', /can.t use this link/.test(await again.page.innerText('h1')) && /already used/.test(await again.page.innerText('main')) && await again.page.locator('[data-testid=invite-problem]').getAttribute('href') === '/club/login')
  await logIn((await visit(again.page, '/club/login'), again.page), EMAIL, 'pw12345678'); await again.page.waitForURL(u => !/login/.test(u.pathname), { timeout: 20000 }).catch(() => {})
  await visit(again.page, '/admin/today'); ok('They can log in with it from now on', new URL(again.page.url()).pathname === '/admin/today')
  const pc = await open(b, null, { viewport: { width: 1280, height: 860 } }); await visit(pc.page, '/club/login')
  ok('Computer: the blue half speaks to clubs, not players', /Your club,\s+full/.test(await pc.page.innerText('aside')) && !/next game/.test(await pc.page.innerText('aside')))
  await visit(pc.page, '/auth/login'); ok("…and the players' log in keeps its own words", /next game/.test(await pc.page.innerText('aside')))
  ok('No page errors', [g, m, again, pc].every(x => x.errors.length === 0), [g, m, again, pc].flatMap(x => x.errors).join(' | '))
} finally { clean() }
await done(b)
