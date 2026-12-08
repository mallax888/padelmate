// Security: a signed-in player talking to the database directly (as anyone poking at the app could) can't change
// what isn't theirs to change: their role, plan or credit; someone else's booking; a share's paid status; prices;
// a free "paid" booking; a gift card; a club's switches. Each attempt is checked against the database afterwards.
import { ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const anon = fs.readFileSync(new URL('../../.env.local', import.meta.url), 'utf8').match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=(.*)/)[1]
const A = PEOPLE.alice.id, B = PEOPLE.ben.id, CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from gift_cards where code = 'PM-HACK-0001'; set session_replication_role = replica; delete from booking_splits where booking_id in (select id from bookings where notes = 'no-tamper'); delete from bookings where notes = 'no-tamper' or stripe_payment_id = 'pi_fake'`)
clean()
const court = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Court 4' limit 1`)
const benBooking = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
  values ('${B}', '${court}', current_date + 6, '06:00', '07:00', 60, 'confirmed', 70, 'card', 'no-tamper', 'pi_nt') returning id`))
const myShare = pick(sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${benBooking}', '${B}', '${A}', 35, 'pending') returning id`))
const albanyLive = sql(`select coalesce((select is_live::text from venue_settings where venue_slug = 'auckland-albany'), 'none')`)

const tok = (await (await fetch('http://localhost:54321/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'content-type': 'application/json', apikey: anon }, body: JSON.stringify({ email: PEOPLE.alice.email, password: 'pw12345678' }) })).json()).access_token
const H = { apikey: anon, authorization: 'Bearer ' + tok, 'content-type': 'application/json', prefer: 'return=minimal' }
const call = (method, path, body) => fetch('http://localhost:54321/rest/v1/' + path, { method, headers: H, body: JSON.stringify(body) }).then(r => r.status).catch(() => 0)
const tries = [
  ['make herself an owner', 'PATCH', `profiles?id=eq.${A}`, { role: 'admin' }, `select role from profiles where id = '${A}'`],
  ['give herself a paid plan', 'PATCH', `profiles?id=eq.${A}`, { membership_tier: 'pro' }, `select membership_tier from profiles where id = '${A}'`],
  ['give herself credit', 'PATCH', `profiles?id=eq.${A}`, { credits: 500 }, `select credits from profiles where id = '${A}'`],
  ["cancel Ben's booking", 'PATCH', `bookings?id=eq.${benBooking}`, { status: 'cancelled' }, `select status from bookings where id = '${benBooking}'`],
  ["change Ben's booking price", 'PATCH', `bookings?id=eq.${benBooking}`, { price_nzd: 1 }, `select price_nzd from bookings where id = '${benBooking}'`],
  ['mark her own share paid', 'PATCH', `booking_splits?id=eq.${myShare}`, { status: 'paid' }, `select status from booking_splits where id = '${myShare}'`],
  ['make her share cheaper', 'PATCH', `booking_splits?id=eq.${myShare}`, { amount_nzd: 1 }, `select amount_nzd from booking_splits where id = '${myShare}'`],
  ['change a court price', 'PATCH', `courts?id=eq.${court}`, { price_per_hour: 1 }, `select price_per_hour from courts where id = '${court}'`],
  ['add a "paid" booking without paying', 'POST', 'bookings', { user_id: A, court_id: court, date: '2027-01-20', start_time: '10:00', end_time: '11:00', duration_minutes: 60, status: 'confirmed', price_nzd: 0, payment_method: 'card', stripe_payment_id: 'pi_fake' }, `select count(*) from bookings where stripe_payment_id = 'pi_fake'`],
  ['hold a court unpaid by dating the booking in the future (it gets the real time)', 'POST', 'bookings', { user_id: A, court_id: court, date: '2027-01-22', start_time: '10:00', end_time: '11:00', duration_minutes: 60, status: 'confirmed', payment_method: 'card', price_nzd: 70, notes: 'no-tamper', created_at: '2030-01-01T00:00:00Z' }, `select count(*) from bookings where notes = 'no-tamper' and created_at > now() + interval '5 minutes'`],
  ['make herself a gift card', 'POST', 'gift_cards', { code: 'PM-HACK-0001', venue_slug: CLUB, amount_cents: 100000, status: 'paid', to_name: 'me', to_email: 'a@b.nz', redeemed_by: A }, `select count(*) from gift_cards where code = 'PM-HACK-0001'`],
  ['switch a club live', 'PATCH', 'venue_settings?venue_slug=eq.auckland-albany', { is_live: true }, `select coalesce((select is_live::text from venue_settings where venue_slug = 'auckland-albany'), 'none')`],
]
try {
  for (const [name, method, path, body, check] of tries) {
    const before = sql(check); const status = await call(method, path, body); const after = sql(check)
    ok(`A player can't ${name}`, before === after, `${before} -> ${after} (HTTP ${status})`)
  }
} finally {
  sql(`update profiles set role = 'member', membership_tier = 'casual', credits = 0 where id = '${A}'`)
  if (albanyLive !== 'none') sql(`update venue_settings set is_live = ${albanyLive} where venue_slug = 'auckland-albany'`)
  clean()
}
await done()
