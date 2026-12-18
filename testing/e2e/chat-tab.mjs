// A game's chat is opened from a booking: on a phone the bottom bar lights Bookings (not More), and the top bar
// still has a Back button.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const id = sql(`select id from bookings where user_id = '${PEOPLE.alice.id}' and status = 'confirmed' and date >= current_date order by date limit 1`)
const b = await chromium.launch()
const a = await open(b, 'alice', devices['iPhone 13']); const p = a.page
await visit(p, `/chat/${id}`); await p.waitForTimeout(600)
ok('Chat page: Bookings is the lit tab', await p.locator('nav a[href="/mybookings"][aria-current=page]').count() >= 1)
ok('…and More is not', await p.locator('[data-testid=tab-more][aria-current=page]').count() === 0)
ok('…and there is still a Back button', await p.locator('[data-testid=top-back]').count() === 1)
await visit(p, '/leagues'); await p.waitForTimeout(400)
ok('A page opened from More still lights More', await p.locator('[data-testid=tab-more][aria-current=page]').count() === 1)
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))
await done(b)
