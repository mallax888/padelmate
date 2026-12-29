// Book a court on a phone: the days on screen come with their taken times, so the Quiet/Busy labels are in the page
// the server sends, and a tapped day's times show with no wait (even with no signal at that moment). Times are still
// checked again after: a court taken since the page opened shows as taken, and a failed check never shows "all free".
import { chromium, devices, open, visit, ok, done, BASE, PEOPLE, pickDate } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const SLUG = 'auckland-takapuna'
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const D = day(3), OTHER = day(4)
const clean = () => sql(`delete from public.bookings where notes = 'book-instant test'`)
// Every court at the club taken at one time (blocked by the club), so that time is full.
const fill = (date, hhmm) => sql(`insert into public.bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method, notes)
  select '${PEOPLE.owner.id}', id, '${date}', '${hhmm}', ('${hhmm}'::time + interval '1 hour')::time, 60, 0, 'blocked', 'staff_block', 'book-instant test'
  from public.courts where venue_slug = '${SLUG}' and is_active`)
clean()
sql(`delete from public.bookings where date = '${D}' and start_time in ('10:00', '11:00', '13:00') and court_id in (select id from public.courts where venue_slug = '${SLUG}')`)
fill(D, '10:00')

const b = await chromium.launch()
const { page, errors } = await open(b, 'alice', { ...devices['Pixel 7'] })

// The page as the server sends it, before any script runs.
const html = await (await page.request.get(BASE + '/book')).text()
const labels = (html.match(/aria-label="[^"]*, (quiet|filling up|nearly full)"/g) ?? []).length
// The page shows one month, so late in the month only a few days can be picked: every one of them must say.
const days = (html.match(/data-testid="date-tile"/g) ?? []).length
ok('Book: how full each day is comes with the page', days > 0 && labels === days, `${labels} labels for ${days} days`)

await visit(page, '/book'); await page.waitForTimeout(800)
const full = t => page.locator(`[aria-label^="${t} is full"], button:disabled:has-text("${t}")`).count()
const free = t => page.getByRole('button', { name: new RegExp(`^${t.replace(':', '\\:')}`) }).first().isEnabled().catch(() => false)
const openDay = async d => {
  await pickDate(page, d)
  await page.locator('[data-testid=length-dial]').nth(1).click()
}

// Taken after the page opened (so not in what came with it): shows once the day is checked again.
fill(D, '13:00')
await openDay(D); await page.waitForTimeout(1500)
ok('A court taken since the page opened shows as taken', await full('1:00 pm') > 0 && await full('10:00 am') > 0 && await free('11:00 am'), JSON.stringify({ one: await full('1:00 pm'), ten: await full('10:00 am') }))

// Fresh page, then no signal: every read of the bookings is refused.
await visit(page, '/book'); await page.waitForTimeout(800)
let blocked = 0
await page.route(/\/rest\/v1\/(court_busy|bookings)/, r => { blocked++; return r.abort() })
await openDay(D); await page.waitForTimeout(700)
ok('Tapping a day: its times show straight away, with no signal', await full('10:00 am') > 0 && await full('1:00 pm') > 0 && await free('11:00 am'), JSON.stringify({ full: await full('10:00 am'), free: await free('11:00 am') }))
ok("…the check after did try (and failing didn't turn taken times free)", blocked > 0 && await full('10:00 am') > 0, `${blocked} reads refused`)
await page.unroute(/\/rest\/v1\/(court_busy|bookings)/)
ok('No page errors', errors.length === 0, errors.join(' | '))
clean()
await done(b)
