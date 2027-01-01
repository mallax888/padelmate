// Scheduled jobs and date checks run on the club's own clock (New Zealand), not the server's (UTC, a day behind
// every New Zealand morning). Gift cards for a chosen day go out from the 15-minute job; an open game that has already
// started is never announced; an expired card is refused on the club's date.
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const CLUB = 'auckland-takapuna'
const NZ = `(now() at time zone 'Pacific/Auckland')::date`
const cron = () => fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json()).catch(() => ({}))
const clean = () => sql(`delete from gift_cards where code in ('PM-JOBD-ATES', 'PM-JOBD-EXPD'); delete from open_matches where notes = 'job-dates'; set session_replication_role = replica; delete from bookings where notes = 'job-dates'`)
clean()
const b = await chromium.launch()
try {
  // A card chosen for a day that has come (yesterday at the club), paid, not sent yet.
  sql(`insert into gift_cards (code, venue_slug, amount_cents, buyer_id, buyer_name, to_name, to_email, status, paid_at, expires_on, send_on)
       values ('PM-JOBD-ATES', '${CLUB}', 5000, '${PEOPLE.alice.id}', 'Alice', 'Jo', 'jo@example.nz', 'paid', now(), ${NZ} + 1095, ${NZ} - 1)`)
  // An open game that started earlier today at the club, not yet announced; Alice asked to be told about games.
  const court = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Court 3' limit 1`)
  const game = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.ben.id}', '${court}', ${NZ}, '00:00', '00:30', 30, 'confirmed', 35, 'card', 'job-dates') returning id`))
  sql(`insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, skill_min, skill_max, notes) values ('${game}', '${PEOPLE.ben.id}', '${CLUB}', '${court}', ${NZ}, '00:00', '00:30', 0, 7, 'job-dates')`)
  sql(`update profiles set open_play_alerts = true where id = '${PEOPLE.alice.id}'; delete from notifications where user_id = '${PEOPLE.alice.id}' and type like 'open_play_alert%'`)
  const r = await cron()
  ok('The 15-minute job sends gift cards whose day has come', (r.giftCardsSent ?? 0) >= 1 && sql(`select sent_at is not null from gift_cards where code = 'PM-JOBD-ATES'`) === 't', JSON.stringify(r))
  ok('An open game that has already started is not announced', Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.alice.id}' and type like 'open_play_alert%'`)) === 0
    && sql(`select alerted_at is not null from open_matches where notes = 'job-dates'`) === 't')

  // A card that expired yesterday at the club is refused.
  sql(`insert into gift_cards (code, venue_slug, amount_cents, buyer_id, buyer_name, to_name, to_email, status, paid_at, expires_on)
       values ('PM-JOBD-EXPD', '${CLUB}', 5000, '${PEOPLE.alice.id}', 'Alice', 'Cara', 'cara@test.nz', 'paid', now() - interval '3 years', ${NZ} - 1)`)
  const c = await open(b, 'cara')
  const st = await c.page.evaluate(async () => (await fetch('/api/gift-cards/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'PM-JOBD-EXPD' }) })).status)
  ok('A gift card that expired yesterday at the club is refused', st === 410, String(st))
} finally {
  sql(`update profiles set open_play_alerts = false where id = '${PEOPLE.alice.id}'`); clean()
}
await done(b)
