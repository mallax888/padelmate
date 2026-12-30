// Coming soon: players see coming-soon clubs (not bookable) with "Tell me"; a coming-soon club's link page takes an
// email; Clubs and fees sets Off / Coming soon / Live and counts who is waiting; going live tells them.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
// Its own starting point, whatever ran before: Albany and Merton Road coming soon, nobody waiting, Browns Bay off.
sql(`insert into venue_settings (venue_slug, is_live, coming_soon) values ('auckland-albany', false, true), ('auckland-merton', false, true), ('auckland-brownsbay', false, false) on conflict (venue_slug) do update set is_live = excluded.is_live, coming_soon = excluded.coming_soon`)
sql(`delete from club_waitlist`); sql(`delete from notifications where type = 'club_open'`)
const b = await chromium.launch()

// Book: Auckland lists Takapuna to book, Albany and Merton Road as coming soon.
const c = await open(b, 'cara')
await visit(c.page, '/book'); await c.page.getByRole('button', { name: /Change$/ }).first().click(); await c.page.waitForTimeout(600)
ok('Book: Takapuna can be booked', await c.page.isVisible('[data-testid=venue-auckland-takapuna]'))
ok('Book: Albany and Merton Road shown as coming soon, not bookable', await c.page.isVisible('[data-testid=soon-club-auckland-albany]') && await c.page.isVisible('[data-testid=soon-club-auckland-merton]') && await c.page.locator('[data-testid=venue-auckland-albany]').count() === 0)
ok('Book: clubs that are off are not shown', !/Indoor Padel Browns Bay/.test(await c.page.content()))
await c.page.click('[data-testid=soon-tell-auckland-albany]'); await c.page.waitForTimeout(800)
ok('Tell me: Cara is on the Albany list', await c.page.isVisible('[data-testid=soon-waiting-auckland-albany]') && sql(`select count(*) from club_waitlist where venue_slug = 'auckland-albany' and user_id = '${PEOPLE.cara.id}'`) === '1')
await visit(c.page, '/book'); await c.page.getByRole('button', { name: /Change$/ }).first().click(); await c.page.waitForTimeout(600)
ok('Tell me: still shows "We\'ll tell you" next time', await c.page.isVisible('[data-testid=soon-waiting-auckland-albany]'))

// A coming-soon club's link page, signed out: email, then nearby live clubs.
const v = await open(b, null)
const page = await visit(v.page, '/c/auckland-merton')
ok('Link page: coming soon, not 404', page.status === 200 && await v.page.isVisible('[data-testid=club-soon-page]'))
ok('Link page: offers Takapuna nearby', /Pacific Padel Takapuna/.test(await v.page.innerText('[data-testid=club-soon-page]')))
await v.page.fill('[data-testid=soon-email]', 'Visitor@Example.nz'); await v.page.click('[data-testid=soon-submit]'); await v.page.waitForTimeout(800)
ok('Link page: email saved (lower case)', await v.page.isVisible('[data-testid=soon-signup-done]') && sql(`select count(*) from club_waitlist where venue_slug = 'auckland-merton' and email = 'visitor@example.nz'`) === '1')
await visit(v.page, '/c/auckland-brownsbay')
ok('Link page: an off club is not bookable, and says so', await v.page.isVisible('[data-testid=club-off-page]'))
ok('Poster: none for a coming-soon club', (await visit(v.page, '/c/auckland-merton/poster')).status === 404)

// The database still refuses bookings at a coming-soon club.
ok('Database: coming soon is not bookable', (() => { try { sql(`set role authenticated; set request.jwt.claims = '{"sub":"${PEOPLE.cara.id}","role":"authenticated"}'; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method) select '${PEOPLE.cara.id}', id, current_date + 3, '10:00', '11:00', 60, 'confirmed', 60, 'card' from courts where venue_slug = 'auckland-albany' limit 1`); return false } catch (e) { return /isn't taking bookings/.test(String(e.stderr ?? e)) } })())

// Clubs and fees: states and waiting counts; going live tells the waiting list.
const o = await open(b, 'owner')
const setClub = async (slug, state) => { await o.page.click(`[data-testid=club-live-row-${slug}]`); await o.page.click(`[data-testid=club-set-${state}-${slug}]`); await o.page.click('[data-testid=sheet-action]'); await o.page.waitForTimeout(1500) }
await visit(o.page, '/platform')
ok('Clubs and fees: Coming soon 2', /Coming soon\s*2/.test(await o.page.innerText('[data-testid=clubs-show-soon]')))
ok('Clubs and fees: Albany shows 1 waiting', /1 waiting to hear/.test(await o.page.innerText('[data-testid=club-live-row-auckland-albany]')))
await setClub('auckland-albany', 'live')
ok('Go live: Albany is live', sql(`select is_live from venue_settings where venue_slug = 'auckland-albany'`) === 't')
ok('Go live: Cara gets an app alert', sql(`select count(*) from notifications where user_id = '${PEOPLE.cara.id}' and type = 'club_open'`) === '1')
ok('Go live: the list is marked told', sql(`select count(*) from club_waitlist where venue_slug = 'auckland-albany' and notified_at is null`) === '0')
await setClub('auckland-merton', 'off')
ok('Switch off: Merton Road is off and hidden', sql(`select is_live::text || coming_soon::text from venue_settings where venue_slug = 'auckland-merton'`) === 'falsefalse' && !!(await visit(v.page, '/c/auckland-merton')) && await v.page.isVisible('[data-testid=club-off-page]'))
ok('No page errors', c.errors.length === 0 && v.errors.length === 0 && o.errors.length === 0, [...c.errors, ...v.errors, ...o.errors].join(' | '))
await done(b)
