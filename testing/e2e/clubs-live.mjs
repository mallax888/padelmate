// Clubs on PadelTech: players only see and book clubs that are switched on; the platform admin switches clubs on and
// off in Clubs and fees; approving a club's sign-up request lists it; the database refuses bookings elsewhere.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const live = slug => sql(`select coalesce((select is_live from venue_settings where venue_slug = '${slug}'), false)`) === 't'
const b = await chromium.launch()

// Players: only Takapuna.
const c = await open(b, 'cara')
// The booking screen starts at your home club; "Change" lists the clubs you can pick.
const clubsOnBook = async () => {
  await visit(c.page, '/book'); await c.page.getByRole('button', { name: /Change$/ }).first().click(); await c.page.waitForTimeout(600)
  // Straight to the clubs in the city you're in; the other cities are one tap away, and back again.
  const clubs = await c.page.content(), here = await c.page.isVisible('[data-testid=venue-auckland-takapuna]')
  await c.page.click('[data-testid=other-city]'); await c.page.waitForTimeout(600); const cities = await c.page.content()
  await c.page.click('[data-testid="city-Auckland"]'); await c.page.waitForTimeout(600)
  ok('Book: Change opens the clubs in your city, not the list of cities', here && !clubs.includes('data-testid="city-Auckland"') && await c.page.isVisible('[data-testid=venue-auckland-takapuna]'))
  return clubs + cities + await c.page.content()
}
const book = await clubsOnBook()
ok('Book: offers Takapuna', /Pacific Padel Takapuna/.test(book))
ok('Book: no clubs that are off', !/Indoor Padel Browns Bay|Padel House NZ|Padel360|Tribe Padel|South Africa|Australia/.test(book))
ok('Club link: Takapuna works', (await visit(c.page, '/c/auckland-takapuna')).status === 200)
await visit(c.page, '/c/auckland-brownsbay')
ok('Club link: a club that is off says so by name, with somewhere to book instead', await c.page.isVisible('[data-testid=club-off-page]') && /Indoor Padel Browns Bay isn.t on PadelTech right now/.test(await c.page.innerText('body')) && !!(await c.page.getAttribute('[data-testid=not-found-action]', 'href')))
ok('Club link: an unknown club gets the PadelTech not-found page', (await visit(c.page, '/c/no-such-club')).status === 404 && await c.page.isVisible('[data-testid=not-found]') && /We couldn.t find that page/.test(await c.page.innerText('body')))
ok('Poster: a club that is off has none', (await visit(c.page, '/c/auckland-brownsbay/poster')).status === 404)

// The database itself refuses a player's booking at a club that is off.
const keys = Object.fromEntries(execFileSync('node', [new URL('../keys.mjs', import.meta.url).pathname]).toString().trim().split('\n').map(l => l.split('=')))
const token = (await (await fetch('http://localhost:54321/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: PEOPLE.cara.email, password: 'pw12345678' }) })).json()).access_token
const albanyCourt = sql(`select id from courts where venue_slug = 'auckland-albany' limit 1`)
const r = await fetch('http://localhost:54321/rest/v1/bookings', { method: 'POST', headers: { apikey: keys.ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ user_id: PEOPLE.cara.id, court_id: albanyCourt, date: sql(`select current_date + 3`), start_time: '10:00', end_time: '11:00', duration_minutes: 60, status: 'confirmed', price_nzd: 60, payment_method: 'card' }) })
ok('Database: refuses a booking at a club that is off', r.status >= 400 && /isn't taking bookings/.test(await r.text()))

// The platform admin switches Albany on, and players can find it.
const o = await open(b, 'owner')
// Tap the club, pick, then press the button.
const setClub = async (slug, state) => { await o.page.click(`[data-testid=club-live-row-${slug}]`); await o.page.click(`[data-testid=club-set-${state}-${slug}]`); await o.page.click('[data-testid=sheet-action]'); await o.page.waitForTimeout(1500) }
await visit(o.page, '/platform/launch')
ok('Launch checklist: the phone apps\u2019 own switches are listed too', await o.page.locator('[data-testid=system-check-row]').count() === 3)
ok('…and never shows a key or a password', !/sk_(test|live)_|whsec_|re_[A-Za-z0-9]{8}/.test(await o.page.content()))
await visit(o.page, '/platform')
const all = Number((await o.page.innerText('[data-testid=clubs-show-all]')).replace(/\D/g, ''))
ok('Clubs and fees: 1 live, every club listed', /Live\s*1/.test(await o.page.innerText('[data-testid=clubs-show-live]')) && all >= 40, String(all))
ok('Clubs and fees: Takapuna shows Live', (await o.page.innerText('[data-testid=club-live-state-auckland-takapuna]')).toLowerCase() === 'live')
// Picking a choice changes nothing until the button is pressed.
await o.page.click('[data-testid=club-live-row-auckland-albany]'); await o.page.click('[data-testid=club-set-live-auckland-albany]'); await o.page.waitForTimeout(600)
ok('Picking Live on its own changes nothing', !live('auckland-albany')); await o.page.keyboard.press('Escape'); await o.page.waitForTimeout(500)
await setClub('auckland-albany', 'live')
ok('Switch on: Albany shows Live and is saved', (await o.page.innerText('[data-testid=club-live-state-auckland-albany]')).toLowerCase() === 'live' && live('auckland-albany'))
ok('Switch on: Albany club link now works', (await visit(c.page, '/c/auckland-albany')).status === 200)
ok('Switch on: Book now offers Albany', /Pacific Padel Albany/.test(await clubsOnBook()))
await visit(o.page, '/platform')
await setClub('auckland-albany', 'off')
ok('Switch off: Albany is off again', !live('auckland-albany') && !!(await visit(c.page, '/c/auckland-albany')) && await c.page.isVisible('[data-testid=club-off-page]'))

// Search and the Live filter.
await o.page.fill('[data-testid=clubs-search]', 'perth')
ok('Search: "perth" shows only Perth clubs', await o.page.locator('[data-testid^=club-live-row-per-]').count() >= 1 && await o.page.locator('[data-testid^=club-live-row-auckland]').count() === 0)
await o.page.fill('[data-testid=clubs-search]', ''); await o.page.click('[data-testid=clubs-show-live]')
ok('Live filter: only Takapuna', await o.page.locator('[data-testid^=club-live-row-]').count() === 1)

// Approving a club's sign-up request lists it as coming soon (the owner opens it); a club that's already live stays live.
sql(`insert into club_requests (club_name, country, city, courts, contact_name, email, status) values ('Padel House NZ', 'New Zealand', 'Wellington', 3, 'Test Owner', 'newowner@test.nz', 'pending')`)
await visit(o.page, '/platform')
ok('Request: shown with "Approve: list as coming soon"', /Approve: list as coming soon/.test(await o.page.innerText('[data-testid=request-row]')))
await o.page.click('[data-testid=approve]'); await o.page.waitForTimeout(2000)
const wState = sql(`select coalesce((select case when is_live then 'live' when coming_soon then 'soon' else 'off' end || '|' || is_open_for_booking from venue_settings where venue_slug = 'wellington'), 'none')`)
ok('Request: approving lists Wellington as coming soon, not open for booking (its owner opens it)', wState === 'soon|false', wState)
// Back as it was, for the tests after this one.
sql(`delete from venue_settings where venue_slug = 'wellington'`); sql(`delete from club_requests where email = 'newowner@test.nz'`); sql(`delete from team_invites where email = 'newowner@test.nz'`)
ok('No page errors', o.errors.length === 0 && c.errors.length === 0, [...o.errors, ...c.errors].join(' | '))

// Only the platform admin.
const d = await open(b, 'desk')
const v = await visit(d.page, '/platform')
ok('Front desk: no Clubs and fees', !/clubs-live/.test(v.html))
const res = await d.page.evaluate(async () => (await fetch('/api/platform/club-live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: 'auckland-albany', live: true }) })).status)
ok('Front desk: cannot switch a club on', res === 403 && !live('auckland-albany'), String(res))
await done(b)
