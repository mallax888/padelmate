// The player's opening page: LET'S PLAY on a court, the next game with a live countdown (tap for Home), or Book a court.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const NOTE = 'play-opening-test'
sql(`delete from bookings where notes = '${NOTE}'`)
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name desc limit 1`)
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
// Cara: nothing booked from now on (moved aside for the test), then one game in 3 days.
const caraFuture = `(user_id = '${PEOPLE.cara.id}' and date >= (now() at time zone 'Pacific/Auckland')::date and status in ('confirmed','pending') and notes is distinct from '${NOTE}')`
const moved = sql(`select coalesce(string_agg(id::text, ','), '') from bookings where ${caraFuture}`)
if (moved) sql(`set session_replication_role = replica; update bookings set status = 'cancelled', notes = coalesce(notes,'') || ' [moved:${NOTE}]' where id in (${moved.split(',').map(i => `'${i}'`).join(',')})`)
const splitsMoved = sql(`select coalesce(string_agg(s.id::text, ','), '') from booking_splits s join bookings b on b.id = s.booking_id where s.user_id = '${PEOPLE.cara.id}' and b.date >= (now() at time zone 'Pacific/Auckland')::date and b.status in ('confirmed','pending')`)
if (splitsMoved) sql(`update booking_splits set status = 'declined' where id in (${splitsMoved.split(',').map(i => `'${i}'`).join(',')})`)

const b = await chromium.launch()
const c = await open(b, 'cara', { ...devices['iPhone 13'] }); const cp = c.page
await cp.goto(BASE + '/'); await cp.waitForLoadState('networkidle')
ok('A player opening the app lands on the opening page', new URL(cp.url()).pathname === '/play' && /LET'S\s*PLAY/.test(await cp.locator('[data-testid=play-headline]').innerText()))
ok('Nothing booked: a Book a court button, and a greeting', await cp.locator('[data-testid=play-book]').count() === 1 && /MORNING|AFTERNOON|EVENING/.test(await cp.locator('[data-testid=play-line]').innerText()))
await cp.locator('[data-testid=play-book]').click(); await cp.waitForURL(/\/book/, { timeout: 15000 }).catch(() => {})
ok('…which opens booking', cp.url().includes('/book'))

sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${PEOPLE.cara.id}', '${court}', '${day(3)}', '18:00', '19:30', 90, 'confirmed', 80, 'card', 'pi_play_opening', '${NOTE}')`)
await cp.goto(BASE + '/'); await cp.waitForLoadState('networkidle')
await cp.locator('[data-testid=play-next]').waitFor({ timeout: 8000 }).catch(() => {})
ok('With a game: the ticket shows the court and the club', /COURT/.test(await cp.locator('[data-testid=play-next]').innerText()) && /Takapuna/.test(await cp.locator('[data-testid=play-next]').innerText()))
ok('…the line says when, e.g. "MON 21 DEC AT 6:00 PM"', /AT 6:00 PM/.test(await cp.locator('[data-testid=play-line]').innerText()))
const t1 = await cp.locator('[data-testid=play-countdown]').innerText()
ok('…and a countdown in days, hours and minutes', /^\d+d \d{2}h \d{2}m$/.test(t1), t1)
await cp.locator('[data-testid=play-next]').click(); await cp.waitForURL(/\/home/, { timeout: 15000 }).catch(() => {})
ok('Tapping the ticket opens Home', new URL(cp.url()).pathname === '/home')
const r = await visit(cp, '/play')
ok('Fits a phone, nothing off the side', r.status === 200 && !r.wide)
ok('No page errors', c.errors.length === 0, c.errors.join(' | '))

// put Cara back
sql(`delete from bookings where notes = '${NOTE}'`)
if (moved) sql(`set session_replication_role = replica; update bookings set status = 'confirmed', notes = nullif(replace(notes, ' [moved:${NOTE}]', ''), '') where id in (${moved.split(',').map(i => `'${i}'`).join(',')})`)
if (splitsMoved) sql(`update booking_splits set status = 'pending' where id in (${splitsMoved.split(',').map(i => `'${i}'`).join(',')})`)
await done(b)
