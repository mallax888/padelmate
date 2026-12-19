// One login, several clubs (072): the club row, switching, All clubs (leaderboard), Add a club with Copy set-up,
// PadelTech's approval adding it to the investor's account, and an investor choosing which clubs a manager runs.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const JO = 'a0000000-0000-0000-0000-0000000000f2'
const NEW = 'Harbourside Test Padel'
const clean = () => sql(`delete from club_access where user_id = '${JO}';
  delete from courts where venue_slug in (select slug from new_clubs where name = '${NEW}');
  delete from club_plans where venue_slug in (select slug from new_clubs where name = '${NEW}');
  delete from cancellation_rules where venue_slug in (select slug from new_clubs where name = '${NEW}');
  delete from regular_settings where venue_slug in (select slug from new_clubs where name = '${NEW}');
  delete from venue_settings where venue_slug in (select slug from new_clubs where name = '${NEW}');
  delete from new_clubs where name = '${NEW}';
  delete from club_requests where club_name = '${NEW}';
  delete from notifications where user_id = '${JO}';
  delete from club_access where user_id = '${PEOPLE.desk.id}' and venue_slug <> 'auckland-takapuna';
  update profiles set managed_venue_slug = 'auckland-takapuna', managed_country = null where id = '${PEOPLE.desk.id}';
  delete from profiles where id = '${JO}'; delete from auth.users where id = '${JO}'`)
clean()
// Jo: an investor of Takapuna and Albany.
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('${JO}', 'jo@test.nz', 'pw12345678', '{"full_name":"Jo Moana"}')`)
sql(`update profiles set full_name = 'Jo Moana', email = 'jo@test.nz', onboarding_completed = true, role = 'admin', managed_venue_slug = 'auckland-takapuna', managed_country = null where id = '${JO}';
  insert into club_access (user_id, venue_slug) values ('${JO}', 'auckland-takapuna'), ('${JO}', 'auckland-albany') on conflict do nothing;
  insert into club_access (user_id, venue_slug) values ('${PEOPLE.desk.id}', 'auckland-takapuna') on conflict do nothing`)
const api = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, d: await r.json().catch(() => ({})) } }, [url, body])

const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage()
await p.goto(`${BASE}/auth/login?with=email`); await p.fill('#login-email', 'jo@test.nz'); await p.fill('input[type=password]', 'pw12345678'); await p.click('button[type=submit]')
await p.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 15000 }).catch(() => {})
await visit(p, '/admin/money')
await p.locator('[data-testid=club-switcher]').waitFor({ timeout: 10000 }).catch(() => {})
ok('The club row shows All clubs, both clubs and +', await p.locator('[data-testid=club-pill-all]').count() === 1 && await p.locator('[data-testid=club-pill]').count() === 2 && await p.locator('[data-testid=club-pill-add]').count() === 1)
ok('…Takapuna is the one open', await p.locator('[data-testid=club-pill][data-slug=auckland-takapuna][aria-current=page]').count() === 1)

await p.locator('[data-testid=club-pill][data-slug=auckland-albany]').click()
await p.waitForTimeout(2500)
ok('Tapping Albany opens Albany', sql(`select managed_venue_slug from profiles where id = '${JO}'`) === 'auckland-albany' && await p.locator('[data-testid=club-pill][data-slug=auckland-albany][aria-current=page]').count() === 1)
ok('…and the page is about Albany now', /Albany/i.test(await p.locator('main').innerText()))
ok('Switching to a club that isn\'t yours is refused', (await api(p, '/api/club/switch', { venueSlug: 'wellington' })).status === 403 && sql(`select managed_venue_slug from profiles where id = '${JO}'`) === 'auckland-albany')

await p.locator('[data-testid=club-pill-all]').click()
await p.waitForURL(u => u.pathname === '/admin/clubs', { timeout: 10000 }).catch(() => {})
await p.locator('[data-testid=all-clubs]').waitFor({ timeout: 10000 }).catch(() => {})
ok('All clubs: a total and every club ranked', await p.locator('[data-testid=all-clubs-total]').count() === 1 && await p.locator('[data-testid=rank-row]').count() === 2)
ok('…most money first', await p.evaluate(() => { const v = [...document.querySelectorAll('[data-testid=rank-row]')].map(e => Number((e.querySelector('.text-right b, .text-right span')?.textContent ?? '').replace(/[^0-9.]/g, '') || 0)); return v[0] >= v[1] }))
await p.locator('[data-testid=rank-row]').first().click()
await p.waitForURL(u => u.pathname === '/admin/money', { timeout: 10000 }).catch(() => {})
ok('Tapping a club opens its Money page', new URL(p.url()).pathname === '/admin/money')

// Add a club, copying Takapuna's set-up.
await visit(p, '/admin/clubs/add')
await p.locator('[data-testid=add-club]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Add a club: name, address, city, courts and Copy set-up', await p.locator('#add-club-name').count() === 1 && await p.locator('[data-testid=add-club-copy]').count() === 2 && await p.locator('[data-testid=add-club-fresh]').count() === 1)
ok('…the button waits for the details', await p.locator('[data-testid=add-club-send]').isDisabled())
await p.fill('#add-club-name', NEW); await p.fill('#add-club-address', '1 Quay Street, Auckland Central'); await p.fill('#add-club-city', 'Auckland')
await p.locator('[data-testid=add-club-copy][data-slug=auckland-takapuna]').click()
await p.locator('[aria-label="Fewer courts"]').click()
await p.locator('[data-testid=add-club-send]').click()
await p.locator('[data-testid=add-club-sent]').waitFor({ timeout: 10000 }).catch(() => {})
const req = sql(`select id || '|' || coalesce(requested_by::text, '') || '|' || coalesce(copy_from, '') || '|' || courts from club_requests where club_name = '${NEW}'`)
ok('Sent for approval: the request is linked to Jo, copying Takapuna, 2 courts', req.endsWith(`|${JO}|auckland-takapuna|2`), req)
await visit(p, '/admin/money')
ok('…and it shows as Pending in the club row', await p.locator('[data-testid=club-pill-pending]').count() === 1)
ok('Asking twice is refused', (await api(p, '/api/club/add', { clubName: NEW, address: '1 Quay Street', city: 'Auckland', courts: 2 })).status === 409)

// PadelTech approves it as a new club: no invite, it joins Jo's account, set-up copied.
const own = await open(b, 'owner'); const op = own.page
await visit(op, '/platform')
const reqId = req.split('|')[0]
ok('Platform page marks it as an existing investor', await op.locator('[data-testid=request-existing]').count() >= 1)
const ap = await api(op, '/api/platform/club-requests', { id: reqId, action: 'approve', venueSlug: 'new' })
const slug = sql(`select slug from new_clubs where name = '${NEW}'`)
ok('Approved: added to Jo\'s clubs, no invite', ap.status === 200 && ap.d?.added === true && sql(`select count(*) from club_access where user_id = '${JO}' and venue_slug = '${slug}'`) === '1' && sql(`select count(*) from team_invites where request_id = '${reqId}'`) === '0', JSON.stringify(ap.d))
ok('…with Takapuna\'s courts and prices copied', sql(`select count(*) from courts where venue_slug = '${slug}'`) === '2' && sql(`select price_per_hour from courts where venue_slug = '${slug}' order by name limit 1`) === sql(`select price_per_hour from courts where venue_slug = 'auckland-takapuna' and is_active order by name limit 1`))
ok('…and Jo is told in the bell', sql(`select count(*) from notifications where user_id = '${JO}' and type = 'club_added'`) === '1')
await visit(p, '/admin/money')
ok('The new club is in Jo\'s club row', await p.locator(`[data-testid=club-pill][data-slug=${slug}]`).count() === 1 && await p.locator('[data-testid=club-pill-pending]').count() === 0)

// Managers: Jo gives the desk manager Albany too, then takes Takapuna away.
sql(`update profiles set managed_venue_slug = 'auckland-takapuna' where id = '${JO}'`)
await visit(p, '/admin/team')
await p.locator('button', { hasText: 'Desk' }).first().click().catch(() => {})
await p.locator('[data-testid=manager-clubs]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Team: one switch per club for a manager', await p.locator('[data-testid=manager-club-switch]').count() === 3)
await p.locator('[data-testid=manager-club-switch][data-slug=auckland-albany]').click(); await p.waitForTimeout(1200)
ok('Switching Albany on gives the manager Albany', sql(`select count(*) from club_access where user_id = '${PEOPLE.desk.id}' and venue_slug = 'auckland-albany'`) === '1')
await p.locator('[data-testid=manager-club-switch][data-slug=auckland-takapuna]').click(); await p.waitForTimeout(1200)
ok('Switching Takapuna off moves them to Albany', sql(`select count(*) from club_access where user_id = '${PEOPLE.desk.id}' and venue_slug = 'auckland-takapuna'`) === '0' && sql(`select managed_venue_slug from profiles where id = '${PEOPLE.desk.id}'`) === 'auckland-albany')
ok('A manager can never be left with no club', (await api(p, '/api/admin/team/clubs', { userId: PEOPLE.desk.id, clubs: [] })).status === 400)
ok('…and can\'t be given a club Jo doesn\'t run', (await api(p, '/api/admin/team/clubs', { userId: PEOPLE.desk.id, clubs: ['auckland-albany', 'wellington'] })).d?.clubs?.includes('wellington') !== true)
await api(p, '/api/admin/team/clubs', { userId: PEOPLE.desk.id, clubs: ['auckland-albany', 'auckland-takapuna'] })

const dk = await open(b, 'desk'); const dp = dk.page
await visit(dp, '/admin/today')
await dp.locator('[data-testid=club-switcher]').waitFor({ timeout: 8000 }).catch(() => {})
ok('The manager sees their two clubs, no All clubs and no +', await dp.locator('[data-testid=club-pill]').count() === 2 && await dp.locator('[data-testid=club-pill-all]').count() === 0 && await dp.locator('[data-testid=club-pill-add]').count() === 0)
ok('A manager can\'t change anyone\'s clubs', (await api(dp, '/api/admin/team/clubs', { userId: PEOPLE.desk.id, clubs: ['auckland-takapuna'] })).status === 403)
ok('…or add a club', (await api(dp, '/api/club/add', { clubName: 'X Club', address: '1 Street', city: 'Auckland', courts: 1 })).status === 403)
ok('…or open All clubs', (await visit(dp, '/admin/clubs'), new URL(dp.url()).pathname !== '/admin/clubs'))

const pl = await open(b, 'alice'); const pp = pl.page
await visit(pp, '/home')
ok('A player can\'t switch clubs', (await api(pp, '/api/club/switch', { venueSlug: 'auckland-takapuna' })).status === 403)

clean()
await done(b)
