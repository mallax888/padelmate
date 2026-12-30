// Batch 3 restyle: Courts, Block a court and Add a court in the shared pop-up, Import players, Xero and Notifications.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const b = await chromium.launch()
const o = await open(b, 'owner'); const p = o.page

// Courts: one row per court with its prices and this week's hours. The old address still works.
await visit(p, '/admin?tab=courts&venue=auckland-takapuna')
ok('Courts: the old link goes to the new page', new URL(p.url()).pathname === '/admin/courts')
ok('Courts: a row for each of the 4 courts', await p.locator('[data-testid=court-row]').count() === 4)
const firstRow = await p.locator('[data-testid=court-row]').first().innerText()
ok('Courts: prices shown', /\$70/.test(firstRow) && /\$80/.test(firstRow), firstRow)
ok("Courts: this week's hours counted", /\d+(\.\d)? h this week/.test(firstRow), firstRow)

// Block a court: tiles and pills, the button says exactly what it does, and it saves.
await p.locator('[data-testid=court-row]').nth(1).click(); await p.click('[data-testid=court-block]')
await p.waitForSelector('[data-testid=block-sheet]', { timeout: 10000 }).catch(() => {})
ok('Block: opens in the shared pop-up', await p.isVisible('[data-testid=block-sheet]'))
await p.click('[data-testid=block-tomorrow]'); await p.getByRole('button', { name: '2:00 pm', exact: true }).click(); await p.click('[data-testid=block-len-120]')
const label = await p.innerText('[data-testid=sheet-action]')
ok('Block: action says court and time', /Block Court 2 · 2–4 pm/.test(label), label)
await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(1500)
const row = sql(`select start_time, end_time, duration_minutes, notes from bookings where status = 'blocked' order by created_at desc limit 1`)
ok('Block: saved as 2–4 pm, 120 min, Maintenance', row === '14:00:00|16:00:00|120|Maintenance', row)
ok('Block: pop-up closed', !(await p.isVisible('[data-testid=block-sheet]')))

// Add a court in the same frame: it starts from the first court's prices.
await visit(p, '/admin/courts?venue=auckland-takapuna'); await p.click('[data-testid=add-court]')
ok("Add court: named and priced like the others to start", await p.inputValue('[data-testid=court-name]') === 'Court 5' && await p.inputValue('[data-testid=court-price]') === '70.00')
await p.fill('[data-testid=court-name]', '')
ok('Add court: the button is off without a name', await p.isDisabled('[data-testid=sheet-action]'))
await p.fill('[data-testid=court-name]', 'Court 9'); await p.fill('[data-testid=court-price]', '65')
ok('Add court: button says "Add Court 9"', (await p.innerText('[data-testid=sheet-action]')) === 'Add Court 9')
await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(1500)
ok('Add court: saved', sql(`select count(*) from courts where name = 'Court 9' and venue_slug = 'auckland-takapuna' and price_per_hour = 65`) === '1')
await p.keyboard.press('Escape')

// Xero before it's switched on: plain words, no setup jargon.
const x = await visit(p, '/admin?tab=xero')
ok('Xero: friendly "coming soon", no setup jargon', await p.isVisible('[data-testid=xero-not-ready]') && !/XERO_CLIENT|environment variable/.test(x.html))

// Import players: three step tiles.
await visit(p, '/players/import?venue=auckland-takapuna')
ok('Import: three step tiles, first is current', await p.locator('[data-testid=import-steps] > div').count() === 3 && (await p.locator('[data-testid=import-steps] > div').first().getAttribute('aria-current')) === 'step')

// Notifications: grouped, coloured, new ones dotted, filters.
sql(`insert into notifications (user_id, type, message, read) values ('${PEOPLE.owner.id}', 'split_request', 'Alice is requesting $35.00 for a court booking.', false), ('${PEOPLE.owner.id}', 'club_announcement', 'Takapuna: Court 4 closed Saturday', true)`)
await visit(p, '/admin/today'); await p.click('[data-testid=sidebar-bell] button'); await p.waitForTimeout(800)
ok('Notifications: panel with Today group', await p.isVisible('[data-testid=notif-panel]') && /TODAY/i.test(await p.innerText('[data-testid=notif-panel]')))
ok('Notifications: the unread one has a blue dot and "1 new"', await p.locator('[data-testid=notif-dot]').count() === 1 && /1 new/.test(await p.innerText('[data-testid=notif-new-count]')))
await p.click('[data-testid=notif-filter-money]')
ok('Notifications: Money filter shows only the payment one', await p.locator('[data-testid=notif-row]').count() === 1 && /requesting/.test(await p.innerText('[data-testid=notif-panel]')))
ok('No page errors', o.errors.length === 0, o.errors.join(' | '))

// Phone: pop-ups slide up from the bottom and fit the screen.
const ph = await open(b, 'owner', devices['iPhone 13'])
await visit(ph.page, '/admin/courts?venue=auckland-takapuna'); await ph.page.locator('[data-testid=court-row]').first().click(); await ph.page.click('[data-testid=court-block]')
await ph.page.waitForSelector('[data-testid=block-sheet]', { timeout: 10000 }).catch(() => {}); await ph.page.waitForTimeout(400)
const box = await ph.page.locator('[data-testid=block-sheet]').boundingBox(); const vh = ph.page.viewportSize().height
ok('Phone: Block a court sits at the bottom of the screen, full width', !!box && Math.abs(box.y + box.height - vh) <= 2 && box.width >= 380, JSON.stringify(box))
ok('Phone: Cancel and the action are on screen without scrolling', await ph.page.evaluate(() => { const r = document.querySelector('[data-testid=sheet-action]').getBoundingClientRect(); return r.bottom <= window.innerHeight && r.top >= 0 }))
// Leave nothing behind: the maintenance block would sit on later tests' courts.
sql(`delete from bookings where status = 'blocked' and notes = 'Maintenance' and start_time = '14:00'`)
await done(b)
