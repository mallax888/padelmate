// Managers look after courts, hours and coaches (Courts, hours & coaches) without ever seeing or setting a price.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const b = await chromium.launch()
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } }); const p = d.page
const api = (url, body) => p.evaluate(async ([u, bd]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) }); return { status: r.status, body: await r.json().catch(() => ({})) } }, [url, body])
const courtsBefore = Number(sql(`select count(*) from courts where venue_slug = '${CLUB}'`))
const hoursBefore = sql(`select coalesce(hours::text, '') from venue_settings where venue_slug = '${CLUB}'`)

await visit(p, '/admin/today')
ok('Manager menu: Courts, hours & coaches', await p.locator('aside a[href="/admin/setup"]', { hasText: 'Courts, hours & coaches' }).count() === 1)
await visit(p, `/admin/setup?venue=${CLUB}`)
ok('The manager screen opens, not the owner\'s', await p.locator('[data-testid=manager-setup]').count() === 1 && await p.locator('[data-testid=running-costs-settings]').count() === 0)
const text = await p.locator('main').innerText()
const dollars = text.match(/\$[  ]?\d[\d,]*/g) ?? []
ok('No prices anywhere on it', dollars.length === 0, dollars.join(', '))

// Hours
await p.locator('[aria-label="Sun open"]').click()
await p.locator('[data-testid=mgr-hours-save]').click(); await p.waitForTimeout(1500)
ok('Opening hours save', sql(`select hours::text from venue_settings where venue_slug = '${CLUB}'`) !== hoursBefore)
ok('Manager can\'t open or close the club, or switch gift cards', (await api('/api/admin/venue-settings', { venueSlug: CLUB, isOpen: false })).status === 403 && (await api('/api/admin/venue-settings', { venueSlug: CLUB, giftCards: false })).status === 403)

// Courts
await p.locator('[data-testid=mgr-court-add]').click(); await p.waitForTimeout(1500)
const added = sql(`select name || '|' || price_per_hour || '|' || coalesce(price_per_hour_peak::text, '-') from courts where venue_slug = '${CLUB}' order by created_at desc limit 1`).split('|')
const first = sql(`select price_per_hour || '|' || coalesce(price_per_hour_peak::text, '-') from courts where venue_slug = '${CLUB}' and is_active and name <> '${added[0]}' order by name limit 1`)
ok('A court added by a manager takes the club\'s price', Number(sql(`select count(*) from courts where venue_slug = '${CLUB}'`)) === courtsBefore + 1 && `${added[1]}|${added[2]}` === first, added.join(' '))
const sneaky = await api('/api/admin/courts', { venueSlug: CLUB, courts: [{ name: 'Cheap Court', type: 'Doubles', pricePerHour: 1 }] })
ok('A manager can\'t set a court\'s price', sneaky.status !== 200 || sql(`select price_per_hour::text from courts where name = 'Cheap Court' and venue_slug = '${CLUB}'`) === first.split('|')[0], JSON.stringify(sneaky))
sql(`delete from courts where name = 'Cheap Court' and venue_slug = '${CLUB}'`)
await visit(p, `/admin/setup?venue=${CLUB}`)
const names = await p.locator('[data-testid=mgr-court-name]').evaluateAll(els => els.map(e => e.value))
const row = p.locator('[data-testid=mgr-court]').nth(names.indexOf(added[0]))
await row.locator('[data-testid=mgr-court-name]').fill('Show Court')
await row.locator('[data-testid=mgr-court-save]').click(); await p.waitForTimeout(1500)
ok('Rename a court', sql(`select count(*) from courts where venue_slug = '${CLUB}' and name = 'Show Court'`) === '1')
const showId = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Show Court'`)
ok('Close a court with nothing booked', (await api('/api/admin/courts/edit', { courtId: showId, isActive: false })).status === 200 && sql(`select is_active from courts where id = '${showId}'`) === 'f')
ok('Reopen it', (await api('/api/admin/courts/edit', { courtId: showId, isActive: true })).status === 200 && sql(`select is_active from courts where id = '${showId}'`) === 't')
const busyCourt = sql(`select c.id from courts c join bookings b on b.court_id = c.id where c.venue_slug = '${CLUB}' and b.date >= current_date and b.status in ('pending','confirmed') limit 1`)
if (busyCourt) ok('A court with games coming up can\'t be closed', (await api('/api/admin/courts/edit', { courtId: busyCourt, isActive: false })).status === 409)
ok('Price fields are ignored on a court edit', (await api('/api/admin/courts/edit', { courtId: showId, pricePerHour: 1 })).status === 400 && sql(`select price_per_hour::text from courts where id = '${showId}'`) === first.split('|')[0])

// Coaches: no price fields for a manager; an update never changes the owner's prices
const coachId = sql(`insert into coaches (venue_slug, name, price_60, hours, active) values ('${CLUB}', 'Priced Coach', 90, '{"mon":{"open":"09:00","close":"12:00"},"tue":null,"wed":null,"thu":null,"fri":null,"sat":null,"sun":null}', true) returning id`).split('\n')[0]
await visit(p, `/admin/setup?venue=${CLUB}`)
await p.locator('[data-testid=coach-row]', { hasText: 'Priced Coach' }).click()
ok('Manager\'s coach sheet has no price boxes', await p.locator('[data-testid=coach-p60]').count() === 0 && await p.locator('[data-testid=coach-price-note]').count() === 1)
await p.locator('[data-testid=coach-focus]').fill('Juniors')
await p.locator('[data-testid=coach-sheet] button', { hasText: 'Save' }).last().click(); await p.waitForTimeout(1500)
ok('Saving keeps the owner\'s price', sql(`select focus || '|' || price_60 from coaches where id = '${coachId}'`) === 'Juniors|90.00')
const r = await api('/api/admin/coaches', { id: coachId, venueSlug: CLUB, name: 'Priced Coach', price60: 1, hours: { mon: { open: '09:00', close: '12:00' }, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null } })
ok('Even sent directly, a manager can\'t change a coach\'s price', r.status === 200 && sql(`select price_60 from coaches where id = '${coachId}'`) === '90.00')

// Clean up
sql(`delete from coaches where id = '${coachId}'; delete from courts where id = '${showId}'`)
sql(hoursBefore ? `update venue_settings set hours = '${hoursBefore}' where venue_slug = '${CLUB}'` : `update venue_settings set hours = null where venue_slug = '${CLUB}'`)
await done(b)
