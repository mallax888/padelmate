// A court the booker never paid for is released after 20 minutes. The booker is told (it showed as booked), friends
// with a share are told plainly why, and nobody is charged. Stripe's payment pages also close after about half an hour.
import { chromium, open, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const uuid = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const clean = () => sql(`delete from notifications where message like '%wasn%t paid for within%' or message like '%didn%t finish paying%'; delete from booking_splits where booking_id in (select id from bookings where notes = 'released-test'); delete from bookings where notes = 'released-test'`)
clean()
const bk = uuid(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, created_at)
  select '${PEOPLE.cara.id}', id, (now() at time zone 'Pacific/Auckland')::date + 8, '06:00', '07:30', 90, 'confirmed', 120, 'card', 'released-test', now() - interval '30 minutes' from courts where venue_slug = 'auckland-takapuna' and name = 'Court 3' limit 1 returning id`))
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${bk}', '${PEOPLE.cara.id}', '${PEOPLE.alice.id}', 30, 'pending')`)
const r = await fetch('http://localhost:3000/api/cron/release-unpaid-bookings', { headers: { Authorization: 'Bearer cron_test_padelmate' } })
const j = await r.json().catch(() => ({}))
ok('The job releases the unpaid court', r.status === 200 && sql(`select status from bookings where id = '${bk}'`) === 'cancelled', JSON.stringify(j).slice(0, 200))
const caraNote = sql(`select message from notifications where user_id = '${PEOPLE.cara.id}' and message like '%paid for within%' order by created_at desc limit 1`)
ok('The booker is told it wasn\u2019t paid for and was released, with no charge', /wasn.t paid for within 20 minutes, so the court was released and you haven.t been charged/.test(caraNote), caraNote)
const aliceNote = sql(`select message from notifications where user_id = '${PEOPLE.alice.id}' and message like '%finish paying%' order by created_at desc limit 1`)
ok('A friend with a share is told why, and that there\u2019s nothing to pay', /didn.t finish paying for the game on .*so the court was released\. There.s nothing to pay\./.test(aliceNote), aliceNote)
ok('Her unpaid share can no longer be paid', sql(`select status from booking_splits where booking_id = '${bk}'`) !== 'pending')

// Stripe's payment page closes after about half an hour.
const browser = await chromium.launch()
const { page } = await open(browser, 'alice')
const c = await page.evaluate(async () => { const res = await fetch('/api/checkout-membership', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ planKey: 'club' }) }); return res.json() })
const id = String(c.url ?? '').split('/').pop()
const s = await (await fetch(`http://localhost:12111/v1/checkout/sessions/${id}`)).json()
const mins = (Number(s.expires_at) - Date.now() / 1000) / 60
ok('Payment pages close after about 32 minutes, not 24 hours', mins > 30 && mins < 34, `expires in ${mins.toFixed(1)} min`)
clean()
await done(browser)
