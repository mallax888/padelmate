// What the payment pages really charge: for a court split three ways (and a free seat on it, which carries no share),
// the booker's checkout and each friend's share add up to exactly the court price.
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const clean = () => sql(`delete from booking_splits where booking_id in (select id from bookings where notes = 'money-test'); delete from bookings where notes = 'money-test'`)
clean()
const bk = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  select '${PEOPLE.cara.id}', id, (now() at time zone 'Pacific/Auckland')::date + 9, '10:00', '11:30', 90, 'confirmed', 1, 'card', 'money-test' from courts where venue_slug = 'auckland-takapuna' and name = 'Court 2' limit 1 returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const split = who => sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${bk}', '${PEOPLE.cara.id}', '${PEOPLE[who].id}', 1, 'pending') returning id`).split('\n')[0]
const benS = split('ben'), aliceS = split('alice')
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status, covered_by) values ('${bk}', '${PEOPLE.cara.id}', null, 0, 'paid', '${PEOPLE.cara.id}')`)
const charged = async url => { const id = new URL(url).pathname.split('/').pop(); return (await (await fetch(`http://localhost:12111/v1/checkout/sessions/${id}`)).json()).amount_total }
const b = await chromium.launch()
try {
  const post = async (who, path, body) => { const o = await open(b, who); await o.page.goto(`${BASE}/home`); const r = await o.page.evaluate(async ([p, bd]) => (await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) })).json(), [path, body]); await o.ctx.close(); return r }
  const c = await post('cara', '/api/create-checkout', { bookingId: bk, courtName: 'Court 2', date: 'x', time: 'x' })
  const be = await post('ben', '/api/pay-split', { splitId: benS })
  const al = await post('alice', '/api/pay-split', { splitId: aliceS })
  const price = Math.round(Number(sql(`select price_nzd from bookings where id = '${bk}'`)) * 100)
  const parts = [await charged(c.url), await charged(be.url), await charged(al.url)]
  ok('Booker + two friends are charged exactly the court price (the free seat carries no share)', parts.reduce((s, x) => s + x, 0) === price, `${parts.join(' + ')} vs ${price}`)
  ok('…each about a third', parts.every(x => Math.abs(x - price / 3) <= 2), parts.join(', '))
} finally { clean() }
await done(b)
