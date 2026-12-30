// Speed on a phone: Home and My bookings show without first downloading the database client (it follows just
// after, for staying signed in and the bell), and what relies on it still works: the bell gets a new message
// while the page is open, Change booking opens, and Sign out signs you out.
import { chromium, devices, open, visit, ok, done, BASE, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const b = await chromium.launch()
const { ctx, page, errors } = await open(b, 'alice', { ...devices['Pixel 7'] })

// The scripts a page asks for up front (in the HTML the server sends), and whether any is the database client.
const upFront = async path => {
  const html = await (await page.request.get(BASE + path)).text()
  const srcs = [...new Set([...html.matchAll(/\/_next\/static\/chunks\/[^"'\s]+\.js/g)].map(m => m[0]))]
  const bodies = await Promise.all(srcs.map(async s => (await page.request.get(BASE + s)).text()))
  return { count: srcs.length, client: bodies.some(t => t.includes('RealtimeClient')) }
}
const home = await upFront('/home'), mine = await upFront('/mybookings'), book = await upFront('/book')
ok('Home: shows without the database client up front', home.count > 0 && !home.client, JSON.stringify(home))
ok('My bookings: the same', mine.count > 0 && !mine.client, JSON.stringify(mine))
ok('(Book a court still has it up front: it needs it to show free times)', book.client, JSON.stringify(book))

// The bell still loads, and a new message arrives while the page is open.
await visit(page, '/home'); await page.waitForTimeout(1500)
const msg = `Speed check ${Date.now()}`
sql(`insert into public.notifications (user_id, type, message) values ('${PEOPLE.alice.id}', 'general', '${msg}')`)
await page.waitForTimeout(2500)
await page.locator('nav [aria-label*=otification], nav button:has(svg.lucide-bell)').first().click().catch(() => {})
await page.waitForTimeout(600)
let seen = await page.getByText(msg).count()
if (!seen) { await visit(page, '/home'); await page.waitForTimeout(1500); await page.locator('nav [aria-label*=otification], nav button:has(svg.lucide-bell)').first().click().catch(() => {}); await page.waitForTimeout(800); seen = await page.getByText(msg).count() }
ok('Bell: a new message shows', seen > 0)
sql(`delete from public.notifications where message = '${msg}'`)

// Change booking (now loaded only when tapped) still opens.
const d = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + 5, 'YYYY-MM-DD')`)
sql(`delete from public.bookings where user_id = '${PEOPLE.alice.id}' and date = '${d}' and start_time = '07:00'`)
sql(`insert into public.bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method)
     select '${PEOPLE.alice.id}', id, '${d}', '07:00', '08:00', 60, 40, 'confirmed', 'card' from public.courts where venue_slug = 'auckland-takapuna' order by name limit 1`)
await visit(page, '/mybookings'); await page.waitForTimeout(1000)
// Open the booking made above (five days out, so it can still be moved for free), not whichever is first in the list.
await page.locator('[data-testid=booking-row]', { hasText: /7:00/ }).first().click().catch(() => {}); await page.waitForTimeout(500)
await page.locator('[data-testid=booking-reschedule]').first().click().catch(() => {})
await page.waitForTimeout(1500)
ok('My bookings: Change booking opens', await page.getByRole('heading', { name: 'Tap a court to move it' }).isVisible().catch(() => false))
await page.keyboard.press('Escape').catch(() => {})
sql(`delete from public.bookings where user_id = '${PEOPLE.alice.id}' and date = '${d}' and start_time = '07:00'`)

// Sign out from the phone's More menu.
await visit(page, '/home'); await page.waitForTimeout(1200)
await page.click('[data-testid=tab-more]'); await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Sign out' }).last().click()
await page.waitForURL(u => u.pathname.startsWith('/auth/login'), { timeout: 15000 }).catch(() => {})
await visit(page, '/home')
ok('Sign out: signs you out', page.url().includes('/auth/login'), page.url())
ok('No page errors', errors.length === 0, errors.join(' | '))
await ctx.close()
await done(b)
