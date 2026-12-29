// Managers look after courts, hours, prices and coaches (the Courts page). Every price a manager sets or changes
// sends the club's owners a note.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const b = await chromium.launch()
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } }); const p = d.page
const api = (url, body) => p.evaluate(async ([u, bd]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) }); return { status: r.status, body: await r.json().catch(() => ({})) } }, [url, body])
const courtsBefore = Number(sql(`select count(*) from courts where venue_slug = '${CLUB}'`))
const hoursBefore = sql(`select coalesce(hours::text, '') from venue_settings where venue_slug = '${CLUB}'`)
// Ben owns the club for this test, so there's an owner to tell.
const benWas = sql(`select role || '|' || coalesce(managed_venue_slug, '') from profiles where id = '${PEOPLE.ben.id}'`).split('|')
sql(`update profiles set role = 'admin', managed_venue_slug = '${CLUB}' where id = '${PEOPLE.ben.id}'`)
sql(`delete from notifications where type = 'price_change'`)
const priceNotes = () => Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type = 'price_change'`))

await visit(p, '/admin/today')
ok('Manager menu: Courts & prices, and Team', await p.locator('aside a[href="/admin/setup"]', { hasText: 'Courts & prices' }).count() === 1 && await p.locator('aside a[href="/admin/team"]').count() === 1)
// Every menu label sits on one line inside the sidebar, and a long name shows in full at the bottom.
const deskName = sql(`select full_name from profiles where id = '${PEOPLE.desk.id}'`)
sql(`update profiles set full_name = 'Malcolm Phillipson-Moffett' where id = '${PEOPLE.desk.id}'`)
let fit = {}
try {
await visit(p, '/admin/today')
fit = await p.evaluate(() => {
  const aside = document.querySelector('aside').getBoundingClientRect()
  const labels = [...document.querySelectorAll('aside [data-testid=sidebar-label]')]
  const over = labels.filter(l => { const r = l.getBoundingClientRect(); return r.right > aside.right - 8 || r.height > 24 }).map(l => l.textContent)
  const n = document.querySelector('[data-testid=profile-name]')
  return { count: labels.length, over, nameFull: !!n && n.scrollHeight <= n.clientHeight + 1 && n.scrollWidth <= n.clientWidth + 1 }
})
} finally {
sql(`update profiles set full_name = ${deskName ? `'${deskName.replace(/'/g, "''")}'` : 'null'} where id = '${PEOPLE.desk.id}'`)
}
ok('Every menu label fits on one line', fit.count > 5 && fit.over.length === 0, JSON.stringify(fit))
ok('A long name shows in full at the bottom', fit.nameFull)
await visit(p, `/admin/setup?venue=${CLUB}`)
ok('The manager screen opens, not the owner\'s', await p.locator('[data-testid=courts-page]').count() === 1 && await p.locator('[data-testid=running-costs-settings]').count() === 0)
ok('Each court shows its prices', /\$\d+[\s\S]*peak \$\d+/.test(await p.locator('[data-testid=court-row]').first().innerText()))
ok('No running costs or payouts on it', await p.locator('[data-testid=running-costs-settings]').count() === 0 && await p.locator('#payouts').count() === 0)

// Hours
await p.click('[data-testid=change-hours]'); await p.click('[data-testid=hours-each]')
await p.locator('[aria-label="Sun open"]').click()
await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(1500)
ok('Opening hours save', sql(`select hours::text from venue_settings where venue_slug = '${CLUB}'`) !== hoursBefore)
ok('Manager can\'t open or close the club, or switch gift cards', (await api('/api/admin/venue-settings', { venueSlug: CLUB, isOpen: false })).status === 403 && (await api('/api/admin/venue-settings', { venueSlug: CLUB, giftCards: false })).status === 403)

// Courts
await p.click('[data-testid=add-court]'); await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(1500)
const added = sql(`select name || '|' || price_per_hour || '|' || coalesce(price_per_hour_peak::text, '-') from courts where venue_slug = '${CLUB}' order by created_at desc limit 1`).split('|')
const first = sql(`select price_per_hour || '|' || coalesce(price_per_hour_peak::text, '-') from courts where venue_slug = '${CLUB}' and is_active and name <> '${added[0]}' order by name limit 1`)
ok('A court added with + Add a court copies the first court\'s prices', Number(sql(`select count(*) from courts where venue_slug = '${CLUB}'`)) === courtsBefore + 1 && `${added[1]}|${added[2]}` === first, added.join(' '))
ok('…and the owner is told', priceNotes() === 1)
const noPrice = await api('/api/admin/courts', { venueSlug: CLUB, courts: [{ name: 'Free Court', type: 'Doubles' }] })
ok('A new court needs a price', noPrice.status === 400)
await visit(p, `/admin/setup?venue=${CLUB}`)
await p.locator('[data-testid=court-row]', { hasText: added[0] }).click(); await p.click('[data-testid=court-rename]')
await p.fill('[data-testid=court-name]', 'Show Court')
await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(1500)
ok('Rename a court', sql(`select count(*) from courts where venue_slug = '${CLUB}' and name = 'Show Court'`) === '1')
const showId = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Show Court'`)
ok('Close a court with nothing booked', (await api('/api/admin/courts/edit', { courtId: showId, isActive: false })).status === 200 && sql(`select is_active from courts where id = '${showId}'`) === 'f')
ok('Reopen it', (await api('/api/admin/courts/edit', { courtId: showId, isActive: true })).status === 200 && sql(`select is_active from courts where id = '${showId}'`) === 't')
const busyCourt = sql(`select c.id from courts c join bookings b on b.court_id = c.id where c.venue_slug = '${CLUB}' and b.date >= current_date and b.status in ('pending','confirmed') limit 1`)
if (busyCourt) ok('A court with games coming up can\'t be closed', (await api('/api/admin/courts/edit', { courtId: busyCourt, isActive: false })).status === 409)
ok('A manager changes a court\'s price', (await api('/api/admin/courts/edit', { courtId: showId, pricePerHour: 66, pricePerHourPeak: null })).status === 200 && sql(`select price_per_hour || '|' || coalesce(price_per_hour_peak::text, '-') from courts where id = '${showId}'`) === '66.00|-')
ok('…and the owner is told the new price', priceNotes() === 2 && /\$66\.00/.test(sql(`select message from notifications where user_id = '${PEOPLE.ben.id}' and type = 'price_change' order by created_at desc limit 1`)))
ok('A silly price is refused', (await api('/api/admin/courts/edit', { courtId: showId, pricePerHour: 0 })).status === 400)
ok('Saving a court without a price change sends no note', (await api('/api/admin/courts/edit', { courtId: showId, isIndoor: false })).status === 200 && priceNotes() === 2)

// Coaches: a manager sets prices too; the owner is told
const coachId = sql(`insert into coaches (venue_slug, name, price_60, hours, active) values ('${CLUB}', 'Priced Coach', 90, '{"mon":{"open":"09:00","close":"12:00"},"tue":null,"wed":null,"thu":null,"fri":null,"sat":null,"sun":null}', true) returning id`).split('\n')[0]
await visit(p, `/admin/setup?venue=${CLUB}`)
await p.click('[data-testid=courts-coaches]')
await p.locator('[data-testid=coach-row]', { hasText: 'Priced Coach' }).click()
ok('Manager\'s coach sheet has price boxes', await p.locator('[data-testid=coach-p60]').count() === 1)
await p.locator('[data-testid=coach-focus]').fill('Juniors')
await p.locator('[data-testid=coach-sheet] button', { hasText: 'Save' }).last().click(); await p.waitForTimeout(1500)
ok('Saving without a price change keeps the price and sends no note', sql(`select focus || '|' || price_60 from coaches where id = '${coachId}'`) === 'Juniors|90.00' && priceNotes() === 2)
const r = await api('/api/admin/coaches', { id: coachId, venueSlug: CLUB, name: 'Priced Coach', price60: 95, hours: { mon: { open: '09:00', close: '12:00' }, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null } })
ok('A manager changes a coach\'s price, and the owner is told', r.status === 200 && sql(`select price_60 from coaches where id = '${coachId}'`) === '95.00' && priceNotes() === 3)

// Clean up
sql(`delete from coaches where id = '${coachId}'; delete from courts where id = '${showId}'`)
sql(`delete from notifications where type = 'price_change'`)
sql(`update profiles set role = '${benWas[0]}', managed_venue_slug = ${benWas[1] ? `'${benWas[1]}'` : 'null'} where id = '${PEOPLE.ben.id}'`)
sql(hoursBefore ? `update venue_settings set hours = '${hoursBefore}' where venue_slug = '${CLUB}'` : `update venue_settings set hours = null where venue_slug = '${CLUB}'`)
await done(b)
