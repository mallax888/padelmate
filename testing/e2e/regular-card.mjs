// A weekly regular on My bookings looks like a single booking: the court, time and price, a bar for the weeks
// (green paid, amber next to pay, grey later), what is next to pay, and two buttons: pay just the next week (lime)
// or every week left. Opening it lists the weeks, with Skip a week and Stop regular.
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
ok('The regular shows like a single booking: court, time, price', await card.locator('[data-testid=booking-court]').count() === 1 && /Every \w+/.test(await card.textContent()) && /1:00 pm/.test(await card.textContent()) && /\$44\.00/.test(await card.textContent()))
ok('A bar with one part per week: 1 green, 1 amber, 2 grey', await card.locator('[data-testid=regular-bar] span').count() === 4 && /1 of 4 weeks paid/.test(await card.textContent()))
ok('It says what is next to pay', /next \w+,? \d+ \w+, by/.test(await card.textContent()))
const next = (await card.locator('[data-testid=regular-pay-next]').textContent()) ?? ''
ok('A small blue Pay button with the next week\'s price, on the weeks line', /^Pay \$44\.00$/.test(next.trim()), next)
ok('Beside it, Pay all pays every week left', ((await card.locator('[data-testid=pay-all-due]').textContent()) ?? '').trim() === 'Pay all 3 · $132.00')
ok('Weekly games are in the list (not off to the side)', await p.evaluate(() => { const r = document.querySelector('[data-testid=regulars]'); const row = document.querySelector('[data-testid=booking-row]'); return !!r && !!row && Math.abs(r.getBoundingClientRect().left - row.getBoundingClientRect().left) < 4 }))
ok('Skip and Stop are tucked away until it is opened', await card.getByText('Stop regular').count() === 0)
await card.locator('[data-testid=regular-toggle]').click()
ok('Opened: each week as a row, with Skip a week and Stop regular', await card.locator('[data-testid=regular-week]').count() === 4 && await card.getByText('Skip a week').count() === 1 && await card.getByText('Stop regular').count() === 1)
const req = p.waitForRequest(r => r.url().includes('/api/create-checkout'))
await card.locator('[data-testid=regular-pay-next]').click()
const body = JSON.parse((await req).postData() ?? '{}')
ok('Paying the next week opens payment for that week only', body.bookingId === ids[1], JSON.stringify(body))
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))

const ph = await open(b, 'alice', devices['iPhone 13'])
const v = await visit(ph.page, '/mybookings')
ok('Phone: fits the screen, with both pay buttons', !v.wide && await ph.page.locator('[data-testid=regular-series] [data-testid=pay-all-due]').count() === 1)
clean()
await done(b)
