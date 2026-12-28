// The money path, end to end: Cara books a court and splits it with Ben, a declined card is refused, she pays her
// half with the test card, Ben pays his half from My bookings, and the booking and both shares end up paid.
// Payments go through the Stripe Checkout stand-in (testing/stripe-stub.mjs), which sends the app the same signed
// message Stripe does.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-F', '|', '-c', q]).toString().trim()
const waitFor = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 300)) } return fn() }
const b = await chromium.launch()

// 1. Cara books Thursday-ish 10 am, with Ben splitting.
const day = sql(`select to_char(current_date + 2, 'FMDy FMDD Mon')`).split(' ').slice(1, 2)[0]
const c = await open(b, 'cara'); const p = c.page
await visit(p, `/book?club=auckland-takapuna&with=${PEOPLE.ben.id}`)
await p.locator('[data-testid=date-tile]').nth(2).click()
await p.locator('[data-testid=length-dial]').nth(1).click()
await p.getByRole('button', { name: /^10:00 am/ }).click()
await p.click('[data-testid=court-continue]')
ok('Booking: Ben is already in the split', /Ben Friend/.test(await p.content()))
await p.click('[data-testid=confirm-continue]'); await p.click('[data-testid=confirm-continue]')
const payBtn = p.locator('[data-testid=booking-pay-now]')
ok('Booking: the big blue Pay button with the amount', /^PAY\s*\$[\d.]+$/i.test((await payBtn.innerText()).trim()))
const share = (await payBtn.innerText()).match(/\$([\d.]+)/)[1]
await payBtn.click()
await p.waitForURL(/localhost:12111\/pay\//, { timeout: 20000 })
ok('Checkout: Cara is charged her half', (await p.textContent('[data-testid=amount]')).startsWith(Number(share).toFixed(2)), `${await p.textContent('[data-testid=amount]')} vs ${share}`)
const booking = sql(`select id, price_nzd from bookings where user_id = '${PEOPLE.cara.id}' and status = 'confirmed' order by created_at desc limit 1`).split('|')
ok('Booking: held while she pays, not yet paid', !!booking[0] && sql(`select coalesce(stripe_payment_id, '') from bookings where id = '${booking[0]}'`) === '')
ok('Booking: her half is half the court price', Math.abs(Number(share) * 2 - Number(booking[1])) < 0.02, `${share} x2 vs ${booking[1]}`)
ok("Friends: Ben isn't asked to pay while Cara is still on the payment page", Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type like 'split_request%' and created_at > now() - interval '5 minutes'`)) === 0)

// 2. A declined card changes nothing; the test card pays.
await p.fill('[data-testid=card]', '4000 0000 0000 0002'); await p.click('[data-testid=pay]')
ok('Checkout: declined card is refused', await p.isVisible('[data-testid=declined]'))
ok('Booking: still unpaid after the declined card', sql(`select coalesce(stripe_payment_id, '') from bookings where id = '${booking[0]}'`) === '')
await p.fill('[data-testid=card]', '4242 4242 4242 4242'); await p.click('[data-testid=pay]')
await p.waitForURL(/\/mybookings/, { timeout: 20000 })
ok('Checkout: back on My bookings after paying', /payment=success/.test(p.url()))
const pi = await waitFor(() => sql(`select coalesce(stripe_payment_id, '') from bookings where id = '${booking[0]}'`))
ok("Booking: Cara's payment recorded", pi.startsWith('pi_test_'), pi)
const split = sql(`select id, status, amount_nzd from booking_splits where booking_id = '${booking[0]}' and user_id = '${PEOPLE.ben.id}'`).split('|')
ok("Split: Ben's share waiting, same as Cara's", split[1] === 'pending' && Math.abs(Number(split[2]) - Number(share)) < 0.02, split.join(' '))
ok('Notification: Ben was asked to pay once Cara had paid, with the court and time', await waitFor(() => Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type like 'split_request%' and message like '%booked%with you%' and created_at > now() - interval '5 minutes'`)) > 0))
await c.ctx.close()

// 3. Ben pays his share from My bookings.
const n = await open(b, 'ben'); const q = n.page
await visit(q, '/mybookings')
const benPay = q.locator('[data-testid=share-pay]').filter({ hasText: `$${Number(share).toFixed(2)}` })
ok('My bookings: Ben sees "Pay" for his share', await benPay.count() > 0)
await benPay.first().click()
await q.waitForURL(/localhost:12111\/pay\//, { timeout: 20000 })
ok('Checkout: Ben is charged his share', (await q.textContent('[data-testid=amount]')).startsWith(Number(share).toFixed(2)))
await q.click('[data-testid=pay]'); await q.waitForURL(/localhost:3000/, { timeout: 20000 })
const st = await waitFor(() => sql(`select status from booking_splits where id = '${split[0]}'`) === 'paid' ? 'paid' : '')
ok("Split: Ben's share is paid", st === 'paid')
ok('Errors: none on either player\'s pages', c.errors.length === 0 && n.errors.length === 0, [...c.errors, ...n.errors].join(' | '))
await n.ctx.close()

// 4. The club sees it paid; Cara sees Ben has paid.
const c2 = await open(b, 'cara')
const mine = await visit(c2.page, '/mybookings')
ok("My bookings: Cara's booking shows Ben paid", /Ben/.test(mine.html) && /paid/i.test(mine.html))
await c2.ctx.close()
ok('Club: the court is now taken at 10 am for everyone else', sql(`select count(*) from court_busy where id = '${booking[0]}'`) === '1')
await done(b)
