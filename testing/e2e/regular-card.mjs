// A weekly run of games on My bookings: every week as a dated tile that says Played, Not played, To play, To pay or
// Later, one line saying what's next, and two buttons: pay just the next week (blue) or every week left. Opening it
// shows Skip a week and Stop these games.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const clean = () => sql(`delete from bookings where notes = 'regular-card'; delete from regulars where user_id = '${PEOPLE.alice.id}' and court_type = 'regular-card'`)
clean()
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and name = 'Court 4' limit 1`)
const reg = pick(sql(`insert into regulars (user_id, venue_slug, court_type, start_time, duration_minutes, start_date, weeks) values ('${PEOPLE.alice.id}', 'auckland-takapuna', 'regular-card', '13:00', 90, current_date + 1, 4) returning id`))
const ids = [0, 1, 2, 3].map(i => pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, regular_id, pay_by, stripe_payment_id)
  values ('${PEOPLE.alice.id}', '${court}', current_date + 1 + ${i * 7}, '13:00', '14:30', 90, 'confirmed', 44, 'card', 'regular-card', '${reg}', (current_date + ${i * 7} - 1)::timestamp + interval '12 hours', ${i === 0 ? "'pi_regular'" : 'null'}) returning id`)))

const b = await chromium.launch()
const a = await open(b, 'alice'); const p = a.page
await visit(p, '/mybookings')
const card = p.locator('[data-testid=regular-series]').first()
ok('The card says which day and time, on which court, and the price to pay', await card.locator('[data-testid=booking-court]').count() === 1 && /\w+days, 1:00 pm/.test(await card.textContent()) && /\$44\.00/.test(await card.textContent()))
const words = c => c.locator('[data-testid=week-status]').allInnerTexts().then(a => a.map(t => t.trim()).join())
ok('Every week is a dated tile that says where it stands', await words(card) === 'To play,To pay,Later,Later' && (await card.locator('[data-testid=regular-week]').allInnerTexts()).every(t => /^\d+ \w{3}/.test(t.trim())), await words(card))
const line = (await card.locator('[data-testid=regular-next]').innerText()).trim()
ok('One line says what is next, and what to pay by when', /^Next: \w{3} \d+ \w{3}, paid\. Pay for \d+ \w{3} by .+\.$/.test(line), line)
const next = (await card.locator('[data-testid=regular-pay-next]').textContent()) ?? ''
ok('A small blue Pay button with the next week\'s price, on the weeks line', /^Pay \$44\.00$/.test(next.trim()), next)
ok('Beside it, Pay all pays every week left', ((await card.locator('[data-testid=pay-all-due]').textContent()) ?? '').trim() === 'Pay all 3 · $132.00')
ok('Weekly games are in the list (not off to the side)', await p.evaluate(() => { const r = document.querySelector('[data-testid=regulars]'); const row = document.querySelector('[data-testid=booking-row]'); return !!r && !!row && Math.abs(r.getBoundingClientRect().left - row.getBoundingClientRect().left) < 4 }))
ok('Skip and Stop are tucked away until it is opened', await card.getByText('Stop these games').count() === 0 && await card.getByText('Skip a week').count() === 0)
await card.locator('[data-testid=regular-toggle]').click()
ok('Opened: Skip a week and Stop these games', await card.getByText('Skip a week').count() === 1 && await card.getByText('Stop these games').count() === 1)
const req = p.waitForRequest(r => r.url().includes('/api/create-checkout'))
await card.locator('[data-testid=regular-pay-next]').click()
const body = JSON.parse((await req).postData() ?? '{}')
ok('Paying the next week opens payment for that week only', body.bookingId === ids[1], JSON.stringify(body))
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))

const ph = await open(b, 'alice', devices['iPhone SE'])
const v = await visit(ph.page, '/mybookings')
ok('Phone: fits the screen, with both pay buttons', !v.wide && await ph.page.locator('[data-testid=regular-series] [data-testid=pay-all-due]').count() === 1)

// Part way through: two weeks gone by (one played, one skipped), one paid for and still to come. It's the last.
clean()
const old = pick(sql(`insert into regulars (user_id, venue_slug, court_type, start_time, duration_minutes, start_date, weeks) values ('${PEOPLE.alice.id}', 'auckland-takapuna', 'regular-card', '13:00', 90, current_date - 18, 4) returning id`))
for (const [i, st] of [[0, 'confirmed'], [1, 'cancelled'], [3, 'confirmed']]) sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, regular_id, stripe_payment_id)
  values ('${PEOPLE.alice.id}', '${court}', current_date - 18 + ${i * 7}, '13:00', '14:30', 90, '${st}', 44, 'card', 'regular-card', '${old}', 'pi_old_${i}')`)
await visit(ph.page, '/mybookings')
const run = ph.page.locator('[data-testid=regular-series]').first(), say = (await run.locator('[data-testid=regular-next]').innerText()).trim()
ok('Which weeks were played and which are left: Played, Not played, Not played, To play', await words(run) === 'Played,Not played,Not played,To play', await words(run))
ok('…and it says which is next, and that it is the last, with the offer to keep going', /^Next: \w{3} \d+ \w{3}, paid\.$/.test(say) && /Your last game is \d+ \w{3}/.test(await run.locator('[data-testid=keep-going]').innerText()), say)
// Straight after booking there's no Book button beside "You're booked!"; closing that brings it back.
await visit(ph.page, '/mybookings?payment=success')
ok('Just booked: "You\'re booked!" shows, with no Book button beside it', await ph.page.locator('[data-testid=booked-celebration]').count() === 1 && await ph.page.locator('[data-testid=new-booking]').count() === 0)
const apart = await ph.page.evaluate(() => { const c = document.querySelector('[data-testid=booked-celebration]'), v = c.querySelector('[data-testid=ticket-venue]').getBoundingClientRect(), m = c.querySelector('[data-testid=ticket-price]').getBoundingClientRect(); return Math.round(m.left - v.right) })
ok('…the club\'s name and the price don\'t run into each other', apart >= 0, `${apart}px apart`)
await ph.page.locator('[data-testid=booked-done]').click()
await ph.page.locator('[data-testid=booked-celebration]').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
ok('…nor after closing it: Book is in the bar at the bottom', await ph.page.locator('[data-testid=new-booking]').count() === 0 && await ph.page.locator('nav a[href="/book"]:visible').count() > 0)
clean()
await done(b)
