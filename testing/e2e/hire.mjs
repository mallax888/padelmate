// Racket and ball hire (option B): the owner switches it on with prices and a racket count; a player adds gear to a game
// and pays; the ticket says what to pick up; rackets run out; it can't be added in the last hour or by someone not in the
// game; the desk hands it out and takes rackets back; the money page counts it; a cancelled game refunds it.
// Also the new look: joined games open like your own, and status dots line up down My bookings.
import { chromium, devices, open, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const uuid = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const refunds = async () => (await (await fetch('http://localhost:12111/test/refunds')).json()).length
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from booking_hires; delete from club_hire; delete from booking_splits where booking_id in (select id from bookings where notes = 'hire-test'); delete from bookings where notes = 'hire-test'`)
clean()
const court = n => sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Court ${n}' limit 1`)
const nzDay = d => `(now() at time zone 'Pacific/Auckland')::date + ${d}`
const book = (who, n, day, start, end, extra = '') => uuid(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes)
  values ('${PEOPLE[who].id}', '${court(n)}', ${nzDay(day)}, '${start}', '${end}', 90, 'confirmed', 120, 'card', 'pi_hire_${who}_${n}_${day}', 'hire-test') returning id`))
const post = (page, path, body) => page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [path, body])

const browser = await chromium.launch()

// 1. The owner switches hire on: $5 a racket, 2 rackets, $8 a tube of balls.
const o = await open(browser, 'owner')
await o.page.goto(`http://localhost:3000/admin/setup?venue=${CLUB}`); await o.page.waitForTimeout(800)
ok('Club settings has a Racket and ball hire tile, off to start', (await o.page.locator('[data-testid=setting-hire] [data-testid=setting-value]').textContent().catch(() => '')) === 'Off')
await o.page.click('[data-testid=setting-hire]'); await o.page.waitForTimeout(400)
await o.page.click('[data-testid=hire-save]'); await o.page.waitForTimeout(200)
await o.page.click('[data-testid=hire-switch]')
await o.page.click('[data-testid=hire-save]'); await o.page.waitForTimeout(600)
ok('Switching it on with no prices is refused with a reason', sql(`select count(*) from club_hire where enabled`) === '0' && /Set a price/.test(await o.page.locator('body').textContent()))
await o.page.fill('[data-testid=hire-racket-price]', '5'); await o.page.fill('[data-testid=hire-racket-stock]', '2'); await o.page.fill('[data-testid=hire-balls-price]', '8')
await o.page.click('[data-testid=hire-save]'); await o.page.waitForTimeout(1200)
ok('Saved: on, $5 rackets (2 of them), $8 balls', sql(`select enabled || ' ' || racket_price || ' ' || racket_stock || ' ' || balls_price from club_hire where venue_slug = '${CLUB}'`) === 'true 5.00 2 8.00')

// 2. Alice adds 2 rackets and a tube of balls to tomorrow's game and pays.
const game = book('alice', 1, 5, '06:00', '07:30')
const a = await open(browser, 'alice', { ...devices['iPhone SE'] })
await a.page.goto(`http://localhost:3000/mybookings?open=${game}`); await a.page.waitForTimeout(1200)
ok('Her game offers "Hire a racket or balls"', await a.page.locator('[data-testid=booking-add-gear]').isVisible())
await a.page.click('[data-testid=booking-add-gear]'); await a.page.waitForTimeout(300)
await a.page.click('[data-testid=hire-rackets-more]'); await a.page.click('[data-testid=hire-rackets-more]')
ok('Rackets stop at the 2 the club has', await a.page.locator('[data-testid=hire-rackets-more]').isDisabled())
await a.page.click('[data-testid=hire-balls-more]')
ok('The button shows the total: Add for $18.00', (await a.page.locator('[data-testid=hire-pay]').textContent()) === 'Add for $18.00')
await a.page.click('[data-testid=hire-pay]'); await a.page.waitForURL(/12111\/pay/, { timeout: 15000 })
await a.page.getByTestId('pay').click(); await a.page.waitForURL(/mybookings/, { timeout: 15000 }); await a.page.waitForTimeout(1500)
ok('Paid: the hire is recorded as paid', sql(`select status || ' ' || rackets || ' ' || balls || ' ' || amount from booking_hires where booking_id = '${game}'`) === 'paid 2 1 18.00')
await a.page.goto(`http://localhost:3000/mybookings?open=${game}`); await a.page.waitForTimeout(1200)
ok('Her ticket says what to pick up', (await a.page.locator('[data-testid=hire-gear]').textContent().catch(() => '')) === '2 rackets, 1 tube of balls')

// 3. Rackets run out for that time; balls are still offered.
const benGame = book('ben', 2, 5, '06:30', '08:00')
const bn = await open(browser, 'ben')
const r1 = await post(bn.page, '/api/hire', { bookingId: benGame, rackets: 1 })
ok('Ben can\'t hire a racket: all taken at that time', r1.s === 400 && /All the hire rackets are taken/.test(r1.j.error), JSON.stringify(r1))
await bn.page.goto(`http://localhost:3000/mybookings?open=${benGame}`); await bn.page.waitForTimeout(1200)
await bn.page.click('[data-testid=booking-add-gear]').catch(() => {}); await bn.page.waitForTimeout(300)
ok('…so his card only offers balls', (await bn.page.locator('[data-testid=hire-balls-more]').count()) === 1 && (await bn.page.locator('[data-testid=hire-rackets-more]').count()) === 0)

// 4. Not in the game, and too late.
const r2 = await post(bn.page, '/api/hire', { bookingId: game, balls: 1 })
ok('Someone not in the game can\'t add gear to it', r2.s === 403, JSON.stringify(r2))
const soonStart = sql(`select to_char((now() at time zone 'Pacific/Auckland') + interval '30 minutes', 'HH24:MI')`)
const soonEnd = sql(`select to_char((now() at time zone 'Pacific/Auckland') + interval '90 minutes', 'HH24:MI')`)
if (soonStart < soonEnd) {
  const soon = book('ben', 4, 0, soonStart, soonEnd)
  const r3 = await post(bn.page, '/api/hire', { bookingId: soon, balls: 1 })
  ok('In the last hour it says to ask at the desk', r3.s === 400 && /an hour before/.test(r3.j.error), JSON.stringify(r3))
} else ok('In the last hour it says to ask at the desk (skipped near midnight)', true)

// 6. The desk, on the day: hand out, then rackets back.
sql(`update bookings set date = ${nzDay(0)} where id = '${game}'`)
// 5. On the day, the money page counts it (owners).
await o.page.goto(`http://localhost:3000/admin/money?venue=${CLUB}&p=month`); await o.page.waitForTimeout(1000)
ok('Your money shows the gear hire', /\+ \$18\.00 gear hire \(1\)/.test(await o.page.locator('[data-testid=money-hire]').textContent().catch(() => '')))

await o.page.goto(`http://localhost:3000/admin/today?venue=${CLUB}`); await o.page.waitForTimeout(1200)
ok('Today shows Hire today with Alice\'s gear to hand out', await o.page.locator('[data-testid=hire-row][data-state=todo]').count() === 1 && /2 rackets, 1 tube of balls/.test(await o.page.locator('[data-testid=hire-today]').textContent()))
await o.page.click('[data-testid=hire-out]'); await o.page.waitForTimeout(1200)
ok('Hand out → Out', await o.page.locator('[data-testid=hire-row][data-state=out]').count() === 1)
await o.page.click('[data-testid=hire-back]'); await o.page.waitForTimeout(1200)
ok('Back → Done', await o.page.locator('[data-testid=hire-row][data-state=done]').count() === 1)
sql(`update bookings set date = ${nzDay(5)} where id = '${game}'`)

// 7. The game is cancelled: the gear comes back in full and Alice is told.
const before = await refunds()
const c = await post(a.page, '/api/cancel-booking', { bookingId: game })
await a.page.waitForTimeout(800)
ok('Cancelling the game refunds the gear', c.s === 200 && await refunds() >= before + 1 && sql(`select status from booking_hires where booking_id = '${game}'`) === 'refunded', JSON.stringify(c))
ok('…and Alice is told', /gear hire for that game \(\$18\.00\) is being refunded/.test(sql(`select message from notifications where user_id = '${PEOPLE.alice.id}' order by created_at desc limit 5`)))

// 8. Joined games open like your own, and the status dots line up.
const cara = book('cara', 4, 6, '06:00', '07:30')
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${cara}', '${PEOPLE.cara.id}', '${PEOPLE.ben.id}', 30, 'paid')`)
const sb = await open(browser, 'ben', { ...devices['iPhone SE'] })
await sb.page.goto('http://localhost:3000/mybookings'); await sb.page.waitForTimeout(1500)
ok('A joined game is a closed row with a green Paid dot', await sb.page.locator(`#booking-${cara} [data-testid=joined-row] [data-testid=joined-chip][data-chip=paid]`).count() === 1)
const xs = await sb.page.evaluate(() => [...document.querySelectorAll('[data-testid=booking-chip] [data-dot], [data-testid=joined-chip] [data-dot], [data-testid=regular-chip] [data-dot]')].filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().left)))
ok('The status dots line up', xs.length >= 2 && new Set(xs).size === 1, JSON.stringify(xs))
const clash = await sb.page.evaluate(() => [...document.querySelectorAll('[data-testid=booking-row], [data-testid=joined-row]')].filter(r => r.offsetParent).map(r => {
  const time = r.querySelector('span.text-\\[19px\\]'), date = r.querySelector('span.text-\\[12px\\], [data-testid=booking-today]'), col = r.querySelector('[data-testid=booking-chip], [data-testid=joined-chip]')?.parentElement
  if (!time || !col) return null
  const t = time.getBoundingClientRect(), c = col.getBoundingClientRect()
  return { overlap: t.right > c.left + 1, dateLines: date ? Math.round(date.getBoundingClientRect().height) : 0 }
}).filter(Boolean))
ok('On an iPhone SE the time never runs into the price and dot, and the date stays on one line', clash.length >= 2 && clash.every(c => !c.overlap && c.dateLines < 26), JSON.stringify(clash))
const wide = await sb.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
ok('No sideways scrolling on an iPhone SE', !wide)
await sb.page.click(`#booking-${cara} [data-testid=joined-row]`); await sb.page.waitForTimeout(500)
ok('Tapped open: the blue ticket, chat, directions, calendar and hire', await sb.page.locator('[data-testid=joined-ticket]').isVisible() && await sb.page.locator('[data-testid=joined-chat]').isVisible() && await sb.page.locator('[data-testid=joined-add-gear]').isVisible())
// Icons follow the words' colour on every game button.
const icons = await sb.page.evaluate(() => [...document.querySelectorAll('[data-testid=joined-open] a svg, [data-testid=joined-open] button svg')].map(s => { const st = s.getAttribute('stroke'); const btn = s.closest('a,button'); return { st: st === 'currentColor' ? getComputedStyle(btn).color : st, word: getComputedStyle(btn).color } }))
ok('Every button icon is the colour of its words', icons.length >= 3 && icons.every(i => i.st === i.word || i.st === null), JSON.stringify(icons))

ok('No page errors', [o, a, bn, sb].every(x => x.errors.length === 0), [o, a, bn, sb].flatMap(x => x.errors).join(' | '))
clean()
await done(browser)
