// Links land on the game: an email's Pay link (?open=<booking>) lights that share; the "X is requesting $30"
// notification opens the first share you owe; your own booking opens itself; nothing owed says so.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const clean = () => sql(`delete from notifications where message like 'LinkTest%'; delete from bookings where notes = 'link-test'`)
clean()
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' order by name limit 1`)
const uuid = s => s.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const book = (who, n, start) => uuid(sql(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, notes) values ('${PEOPLE[who].id}', '${court}', '${day(n)}', '${start}', '${start.replace(/^(\d\d)/, h => String(Number(h) + 1).padStart(2, '0'))}', 60, 'confirmed', 120, 'link-test') returning id`))
const benGame = book('ben', 12, '17:00'), benGame2 = book('ben', 13, '19:00')
sql(`insert into booking_splits (booking_id, user_id, invited_by, amount_nzd, status) values ('${benGame}', '${PEOPLE.alice.id}', '${PEOPLE.ben.id}', 30, 'pending'), ('${benGame2}', '${PEOPLE.alice.id}', '${PEOPLE.ben.id}', 25, 'pending')`)
const b = await chromium.launch()
const a = await open(b, 'alice', { viewport: { width: 375, height: 667 } })
const p = a.page

// 1. The email's Pay link: the second game's share, lit and on screen.
await visit(p, `/mybookings?open=${benGame2}`); await p.waitForTimeout(1200)
const lit = await p.locator('[data-share-row][data-lit=yes]').getAttribute('id')
ok('Email link lights the share for that game', lit === `share-${benGame2}`, lit)
ok('…and scrolls it onto the screen', await p.locator(`#share-${benGame2}`).evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }))

// 2. The bell: "Ben is requesting $30" opens My bookings on the first share owed (not Find a game).
sql(`insert into notifications (user_id, type, message) values ('${PEOPLE.alice.id}', 'split_request', 'LinkTest Ben is requesting $30.00 for a court booking.')`)
const d = await open(b, 'alice'); const dp = d.page
await visit(dp, '/home'); await dp.waitForTimeout(600)
await dp.click('[data-testid=sidebar-bell] button'); await dp.waitForTimeout(500)
await dp.locator('[data-testid=notif-row]', { hasText: 'LinkTest Ben is requesting' }).first().click()
await dp.waitForURL(/\/mybookings\?open=owed/, { timeout: 10000 }).catch(() => {})
ok('Tapping the request notification opens My bookings, not Find a game', /\/mybookings\?open=owed/.test(dp.url()), dp.url())
await dp.waitForTimeout(1000)
ok('…with the first share owed lit', (await dp.locator('[data-share-row][data-lit=yes]').count()) === 1)

// 3. Your own booking opens itself.
const own = book('alice', 14, '08:00')
await visit(p, `/mybookings?open=${own}`); await p.waitForTimeout(1200)
ok('A link to your own booking opens it', await p.locator(`#booking-${own} [data-testid=booking-close]`).count() === 1)

// 4. Nothing owed says so.
const c = await open(b, 'cara', { viewport: { width: 375, height: 667 } })
await visit(c.page, '/mybookings?open=owed'); await c.page.waitForTimeout(1200)
ok('Nothing owed: says you are all square', /all square/.test(await c.page.content()))
// 5. Ben cancels his game: Alice (share unpaid) is told, with nothing to pay; her old Pay link says it's off.
const r = await (await open(b, 'ben')).page.evaluate(async id => (await fetch('/api/cancel-booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: id }) })).status, benGame)
ok('Ben cancels his game', r === 200, String(r))
const told = sql(`select message from notifications where user_id = '${PEOPLE.alice.id}' and split_part(type, ':', 1) = 'booking_cancelled' order by created_at desc limit 1`)
ok('Alice is told it was cancelled, and that there is nothing to pay', /Ben cancelled the game on .* There.s nothing to pay\./.test(told), told)
await visit(p, `/mybookings?open=${benGame}`); await p.waitForTimeout(1000)
ok('Her old Pay link now says "This game was cancelled"', await p.isVisible('[data-testid=open-gone]') && await p.locator(`#share-${benGame}`).count() === 0)
sql(`delete from notifications where split_part(type, ':', 1) = 'booking_cancelled' and user_id = '${PEOPLE.alice.id}'`)
ok('No page errors', a.errors.length === 0 && c.errors.length === 0, [...a.errors, ...c.errors].join(' | '))
clean()
await done(b)
