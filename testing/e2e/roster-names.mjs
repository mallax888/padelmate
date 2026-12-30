// Booking details for an Open play game: each person once (the app seats the organizer in their own game too), and a
// friend who only shares the cost is listed as well.
import { chromium, open, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name limit 1`), day = `(now() at time zone 'Pacific/Auckland')::date + 9`
const wipe = () => sql(`set session_replication_role = replica; delete from open_match_players where match_id in (select id from open_matches where notes = 'roster-names'); delete from open_matches where notes = 'roster-names'; delete from booking_splits where booking_id in (select id from bookings where notes = 'roster-names'); delete from bookings where notes = 'roster-names'`)
wipe()
const id = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${PEOPLE.alice.id}', '${court}', ${day}, '07:00', '08:00', 60, 'confirmed', 60, 'card', 'roster-names') returning id`)
const m = sql(`set session_replication_role = replica; insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes) values ('${id}', '${PEOPLE.alice.id}', 'auckland-takapuna', '${court}', ${day}, '07:00', '08:00', 'public', 'casual', 0, 7, 4, 'roster-names') returning id`)
sql(`set session_replication_role = replica; insert into open_match_players (match_id, player_id, status) values ('${m}', '${PEOPLE.alice.id}', 'accepted'), ('${m}', '${PEOPLE.cara.id}', 'accepted'); insert into booking_splits (booking_id, user_id, amount_nzd, status) values ('${id}', '${PEOPLE.ben.id}', 20, 'pending'), ('${id}', '${PEOPLE.cara.id}', 20, 'paid')`)
const b = await chromium.launch()
try {
  sql(`set session_replication_role = replica; update profiles set sees_money = false where id = '${PEOPLE.desk.id}'`)
  const d = await open(b, 'desk')
  const r = await d.page.evaluate(async x => (await fetch(`/api/admin/booking-roster?bookingId=${x}`)).json(), id), ids = (r.players ?? []).map(p => p.playerId)
  ok('Everyone is listed once: the organizer, the player who joined, and the friend sharing the cost', ids.length === 3 && new Set(ids).size === 3 && [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id].every(x => ids.includes(x)), JSON.stringify(r.players ?? r))
  ok('…the organizer first', r.players?.[0]?.role === 'organizer' && ids[0] === PEOPLE.alice.id)
  ok('…and a manager with “Sees the money” off gets no amounts', !/amount|priceNzd|paidTotal/.test(JSON.stringify(r)))

  // A private booking: the club sees who shares the cost and who has paid, and can swap a player
  const make = (slug, who) => { const c = sql(`select id from courts where venue_slug = '${slug}' and is_active order by name limit 1`); return sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${who}', '${c}', ${day}, '09:00', '10:00', 60, 'confirmed', 60, 'card', 'roster-names') returning id`) }
  const get = (pg, x) => pg.evaluate(async y => { const q = await fetch(`/api/admin/booking-roster?bookingId=${y}`); return { status: q.status, ...(await q.json()) } }, x)
  const swap = (pg, rowId, to) => pg.evaluate(async y => { const q = await fetch('/api/admin/replace-player', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(y) }); return { status: q.status, ...(await q.json()) } }, { type: 'split', rowId, newPlayerId: to })
  const p1 = make('auckland-takapuna', PEOPLE.alice.id)
  sql(`set session_replication_role = replica; insert into booking_splits (booking_id, user_id, amount_nzd, status) values ('${p1}', '${PEOPLE.ben.id}', 20, 'paid')`)
  const v = await get(d.page, p1), ben = (v.players ?? []).find(p => p.playerId === PEOPLE.ben.id)
  ok('A private booking shows the friend sharing the cost, and that they paid', v.players?.length === 2 && ben?.paymentStatus === 'paid', JSON.stringify(v).slice(0, 300))
  ok('…a manager gets no amounts there either', !/amount|priceNzd|paidTotal/.test(JSON.stringify(v)))
  const s = await swap(d.page, ben?.rowId, PEOPLE.cara.id)
  ok('…and Swap works', s.success === true && sql(`select user_id from booking_splits where booking_id = '${p1}'`) === PEOPLE.cara.id, JSON.stringify(s))
  // The same manager plays in a game at another club: they get nothing of the club's view there
  const other = sql(`select venue_slug from courts where is_active and venue_slug <> 'auckland-takapuna' order by venue_slug limit 1`), desk = sql(`select id from profiles where full_name = 'Dan Desk' limit 1`), p2 = make(other, desk)
  sql(`set session_replication_role = replica; insert into booking_splits (booking_id, user_id, amount_nzd, status) values ('${p2}', '${PEOPLE.ben.id}', 20, 'pending')`)
  const far = await get(d.page, p2), row = sql(`select id from booking_splits where booking_id = '${p2}'`), fs = await swap(d.page, row, PEOPLE.cara.id)
  ok('Their own game at a club they do not run: no club view', far.status === 404 && !far.players, JSON.stringify(far).slice(0, 160))
  ok('…and no swapping there', fs.status === 403 && sql(`select user_id from booking_splits where booking_id = '${p2}'`) === PEOPLE.ben.id, JSON.stringify(fs))
  const al = await open(b, 'alice'); ok('A player gets nothing', (await get(al.page, p1)).status === 403)
} finally { wipe() }
sql(`set session_replication_role = replica; update profiles set sees_money = true where id = '${PEOPLE.desk.id}'`)
await done(b)
