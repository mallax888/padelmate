// A share's Stripe page opened before the game was cancelled can still be paid for up to a day.
// That money must go straight back, and the player is told why.
import { chromium, open, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const uuid = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const refunds = async () => (await (await fetch('http://localhost:12111/test/refunds')).json()).length
const clean = () => sql(`delete from notifications where message like 'That game was cancelled before your payment%'; delete from booking_splits where booking_id in (select id from bookings where notes = 'late-share'); delete from bookings where notes = 'late-share'`)
clean()
const bk = uuid(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  select '${PEOPLE.cara.id}', id, (now() at time zone 'Pacific/Auckland')::date + 11, '17:00', '18:30', 90, 'confirmed', 120, 'card', 'late-share' from courts where venue_slug = 'auckland-takapuna' and name = 'Court 2' limit 1 returning id`))
const split = uuid(sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${bk}', '${PEOPLE.cara.id}', '${PEOPLE.alice.id}', 30, 'pending') returning id`))
const browser = await chromium.launch()
const { page } = await open(browser, 'alice')
const r = await page.evaluate(async id => { const res = await fetch('/api/pay-split', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ splitId: id }) }); return { s: res.status, j: await res.json().catch(() => ({})) } }, split)
ok('Alice opens the Stripe page for her share', r.s === 200 && !!r.j.url, JSON.stringify(r).slice(0, 200))
// Cara cancels the game while Alice's page is still open.
sql(`update bookings set status = 'cancelled' where id = '${bk}'; update booking_splits set status = 'cancelled' where booking_id = '${bk}'`)
const before = await refunds()
await page.goto(r.j.url); await page.getByTestId('pay').click(); await page.waitForTimeout(2500)
ok('Paying after the cancel is refunded straight away', await refunds() === before + 1, `refunds ${before} → ${await refunds()}`)
ok('Her share stays cancelled, not paid', sql(`select status from booking_splits where id = '${split}'`) === 'cancelled')
const note = sql(`select message from notifications where user_id = '${PEOPLE.alice.id}' and message like 'That game was cancelled before your payment%' order by created_at desc limit 1`)
ok('Alice is told it was cancelled and her money is coming back', /refunded to your card/.test(note) && /\$\d/.test(note), note)
// A normal payment on a live game is not refunded.
const bk2 = uuid(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  select '${PEOPLE.cara.id}', id, (now() at time zone 'Pacific/Auckland')::date + 11, '19:00', '20:30', 90, 'confirmed', 120, 'card', 'late-share' from courts where venue_slug = 'auckland-takapuna' and name = 'Court 2' limit 1 returning id`))
const split2 = uuid(sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${bk2}', '${PEOPLE.cara.id}', '${PEOPLE.alice.id}', 30, 'pending') returning id`))
const r2 = await page.evaluate(async id => { const res = await fetch('/api/pay-split', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ splitId: id }) }); return { s: res.status, j: await res.json().catch(() => ({})) } }, split2)
const before2 = await refunds()
await page.goto(r2.j.url); await page.getByTestId('pay').click(); await page.waitForTimeout(2500)
ok('A share on a live game is paid and kept', sql(`select status from booking_splits where id = '${split2}'`) === 'paid' && await refunds() === before2)
clean()
await done(browser)
