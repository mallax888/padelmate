// Three everyday helpers: "Who won?" on a player's Home (only counts once another player says yes), check-in on the
// manager's Today (Arrived, counts, not-checked-in with no-show), and the owner's idea results on Ideas.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const NOTE = 'helpers-test'
const clean = () => sql(`delete from result_claims where booking_id in (select id from bookings where notes = '${NOTE}');
  delete from matches where booking_id in (select id from bookings where notes = '${NOTE}');
  delete from bookings where notes = '${NOTE}'; delete from club_ideas where venue_slug = '${CLUB}'; delete from idea_nudges;
  delete from notifications where type in ('result_confirm', 'result_confirmed', 'result_rejected')`)
clean()
const insert = q => sql(`set session_replication_role = replica; ${q}`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const court = n => sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1 offset ${n}`)
const yday = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date - 1, 'YYYY-MM-DD')`)
const today = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const pts = id => Number(sql(`select ranking_points from profiles where id = '${id}'`))

// A game yesterday: Alice booked, Ben and Cara joined.
const game = (hour, c) => {
  const id = insert(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.alice.id}', '${court(c)}', '${yday}', make_time(${hour}, 0, 0), make_time(${hour + 1}, 0, 0), 60, 'confirmed', 60, 'card', '${NOTE}') returning id`)
  for (const who of ['ben', 'cara']) sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${PEOPLE.alice.id}', '${PEOPLE[who].id}', 20, 'paid')`)
  return id
}
const g1 = game(6, 0)

const b = await chromium.launch()
const a = await open(b, 'alice'); const ap = a.page
await visit(ap, '/home')
ok('Who won?: shows on Home after a game', await ap.locator('[data-testid=who-won]').count() === 1 && /Court/.test(await ap.locator('[data-testid=who-won]').innerText()))
ok('…with the players as two sides', /You & /.test(await ap.locator('[data-testid=who-won-side-1]').innerText()))
await ap.locator('[data-testid=who-won-side-1]').click()
await ap.locator('[data-testid=who-won-add-set]').click()
await ap.locator('[data-testid=who-won-set-0-t1]').fill('6'); await ap.locator('[data-testid=who-won-set-0-t2]').fill('4')
const before = { alice: pts(PEOPLE.alice.id), ben: pts(PEOPLE.ben.id) }
await ap.locator('[data-testid=who-won-save]').click()
await ap.waitForTimeout(1500)
ok('Save result: waits for another player', sql(`select status || '|' || winner_team || '|' || sets::text from result_claims where booking_id = '${g1}'`) === 'waiting|1|[{"t1": 6, "t2": 4}]')
ok('…no points yet', pts(PEOPLE.alice.id) === before.alice && sql(`select count(*) from matches where booking_id = '${g1}'`) === '0')
ok('…and the card goes', await ap.locator('[data-testid=who-won]').count() === 0)
ok('The other players get a note to confirm', sql(`select count(*) from notifications where type = 'result_confirm' and user_id in ('${PEOPLE.ben.id}', '${PEOPLE.cara.id}')`) === '2')
const claim1 = sql(`select id from result_claims where booking_id = '${g1}'`)
const own = await ap.evaluate(async id => (await fetch('/api/results', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, yes: true }) })).status, claim1)
ok('The player who sent it cannot confirm it themselves', own === 404, String(own))

const bn = await open(b, 'ben'); const bp = bn.page
await visit(bp, '/home')
await bp.locator('[data-testid=confirm-result]').waitFor({ timeout: 8000 }).catch(() => {})
const pop = await bp.locator('[data-testid=confirm-result]').innerText().catch(() => '')
ok('Ben gets the pop-up: who beat whom and the score', /You & Alice beat Cara|Alice & You beat Cara/.test(pop) && /6-4/.test(pop), pop.slice(0, 160))
await bp.locator('[data-testid=confirm-result-yes]').click()
await bp.waitForTimeout(1500)
ok('Yes: the result counts, once', sql(`select status from result_claims where id = '${claim1}'`) === 'confirmed' && sql(`select count(*) from matches where booking_id = '${g1}'`) === '1')
ok('…and the winners get their points', pts(PEOPLE.alice.id) > before.alice && pts(PEOPLE.ben.id) > before.ben)
ok('…and Alice is told', sql(`select count(*) from notifications where type = 'result_confirmed' and user_id = '${PEOPLE.alice.id}'`) === '1')
const again = await bp.evaluate(async id => (await fetch('/api/results', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, yes: true }) })).status, claim1)
ok('A second Yes changes nothing', again === 409 && sql(`select count(*) from matches where booking_id = '${g1}'`) === '1', String(again))
const c = await open(b, 'cara'); const cp = c.page
await visit(cp, '/home')
ok('Cara is not asked once it is confirmed', await cp.locator('[data-testid=confirm-result]').count() === 0 && await cp.locator('[data-testid=who-won]').count() === 0)

// No: it goes back.
const g2 = game(9, 1)
await visit(ap, '/home')
await ap.locator('[data-testid=who-won-side-2]').click()
await ap.locator('[data-testid=who-won-save]').click(); await ap.waitForTimeout(1500)
await visit(bp, '/home')
await bp.locator('[data-testid=confirm-result-no]').click(); await bp.waitForTimeout(1500)
ok('No: nothing counts and Alice is told', sql(`select status from result_claims where booking_id = '${g2}'`) === 'rejected' && sql(`select count(*) from matches where booking_id = '${g2}'`) === '0'
  && sql(`select count(*) from notifications where type = 'result_rejected' and user_id = '${PEOPLE.alice.id}'`) === '1')
await visit(ap, '/home')
ok('…and Alice can send it again', await ap.locator('[data-testid=who-won]').count() === 1)
await visit(cp, '/home')
await cp.locator('[data-testid=who-won-skip]').click(); await cp.waitForTimeout(1200)
ok('Skip: Cara is not asked about that game again', sql(`select count(*) from result_skips where user_id = '${PEOPLE.cara.id}' and booking_id = '${g2}'`) === '1' && await cp.locator('[data-testid=who-won]').count() === 0)
const bad = await ap.evaluate(async ([id, t]) => (await fetch('/api/results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: id, team1: [t], team2: ['a0000000-0000-0000-0000-000000000001'], winnerTeam: 1 }) })).status, [g2, PEOPLE.alice.id])
ok('A result naming someone who did not play is refused', bad === 400, String(bad))

// Check-in on Today.
const hourNow = Number(sql(`select extract(hour from now() at time zone 'Pacific/Auckland')`))
const minNow = Number(sql(`select extract(minute from now() at time zone 'Pacific/Auckland')`))
const d = await open(b, 'desk'); const dp = d.page
if (hourNow >= 1 && hourNow < 20) {
  const soon = insert(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.cara.id}', '${court(2)}', '${today}', make_time(${hourNow + 1}, 30, 0), make_time(${hourNow + 2}, 30, 0), 60, 'confirmed', 60, 'card', '${NOTE}') returning id`)
  const startMin = hourNow * 60 + minNow - 20
  const late = insert(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.ben.id}', '${court(3)}', '${today}', make_time(${Math.floor(startMin / 60)}, ${startMin % 60}, 0), make_time(${Math.floor(startMin / 60) + 1}, ${startMin % 60}, 0), 60, 'confirmed', 60, 'card', '${NOTE}') returning id`)
  await visit(dp, `/admin/today?venue=${CLUB}`)
  ok('Today: arrived / to come / owe counts', await dp.locator('[data-testid=check-in-strip]').count() === 1)
  const row = dp.locator('[data-testid=next-up] [data-testid=check-in]').first()
  ok('Next up: each game has Arrived', await dp.locator('[data-testid=next-up] [data-testid=check-in]').count() >= 1)
  await row.click(); await dp.waitForTimeout(1200)
  ok('Arrived: saved with the time, and shows ✓ Arrived', sql(`select count(*) from bookings where notes = '${NOTE}' and date = '${today}' and checked_in_at is not null`) === '1'
    && /Arrived \d/.test(await dp.locator('[data-testid=checked-in]').first().innerText().catch(() => '')))
  ok('A game 20 minutes in with nobody checked in shows', /Not checked in/i.test(await dp.locator('[data-testid=not-checked-in]').innerText().catch(() => '')))
  await dp.locator('[data-testid=late-no-show]').first().click(); await dp.waitForTimeout(1200)
  ok('No-show: recorded', sql(`select no_show_at is not null from bookings where id = '${late}'`) === 't')
  const asPlayer = await ap.evaluate(async id => (await fetch('/api/admin/check-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: id, arrived: true }) })).status, soon)
  ok('A player cannot check people in', asPlayer === 403, String(asPlayer))
} else ok('Check-in: (skipped in the middle of the night, no games to check)', true)

// Idea results for the owner.
sql(`insert into club_ideas (venue_slug, kind, settings, status, starts_on, ends_on) values
  ('${CLUB}', 'last_minute', '{"percent": 30, "hours": 2}', 'trying', '${today}'::date - 7, '${today}'::date + 20),
  ('${CLUB}', 'welcome', '{}', 'trying', '${today}'::date - 1, '${today}'::date + 26)`)
insert(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, created_at)
  values ('${PEOPLE.ben.id}', '${court(1)}', '${yday}', '20:00', '21:00', 60, 'confirmed', 49, 'card', '${NOTE}', (('${yday} 19:00')::timestamp at time zone 'Pacific/Auckland')) returning id`)
const o = await open(b, 'owner'); const op = o.page
await visit(op, `/admin/suggestions?venue=${CLUB}`)
const lm = await op.locator('[data-testid=idea-running-last_minute]').innerText().catch(() => '')
ok('Idea results: last-minute shows courts filled and money', /[1-9]\d*\s*courts? filled/i.test(lm) && /\+\$\d+/.test(lm) && /alerts sent/i.test(lm) && /given in discount/i.test(lm), lm.replace(/\s+/g, ' ').slice(0, 200))
ok('…with a verdict', /Working: \$\d+ from courts that were empty/.test(lm))
const wl = await op.locator('[data-testid=idea-running-welcome]').innerText().catch(() => '')
ok('Welcome: first visits, and "too early" in its first weeks', /first visit/i.test(wl) && /came back/i.test(wl) && /Too early to tell|Working/.test(wl), wl.replace(/\s+/g, ' ').slice(0, 200))

ok('No page errors', [a, bn, c, d, o].every(x => x.errors.length === 0), [a, bn, c, d, o].flatMap(x => x.errors).join(' | '))
clean()
await done(b)
