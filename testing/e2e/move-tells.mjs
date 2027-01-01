// Moving a booking, by the club or the player: everyone in the game is told once, in plain words; the Play page follows;
// it has to fit opening hours; a walk-in and blocked time tell nobody; and nobody can move a game at a club they don't run.
import { chromium, open, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`, R = 'set session_replication_role = replica;', { alice, ben, cara } = PEOPLE
const cs = sql(`select id from courts where venue_slug = '${C}' and is_active order by name`).split('\n'), day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`), desk = sql(`select id from profiles where full_name = 'Dan Desk'`)
const wipe = () => sql(`${R} delete from notifications where type like 'booking_rescheduled%'; delete from game_chat_messages where booking_id in (select id from bookings where notes like '%move-tells'); delete from open_match_players where match_id in (select id from open_matches where notes = 'move-tells'); delete from open_matches where notes = 'move-tells'; delete from booking_splits where booking_id in (select id from bookings where notes like '%move-tells'); delete from bookings where notes like '%move-tells'`)
wipe()
const make = (who, court, from, to, o = {}) => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${who}', '${court}', ${T} + 6, '${from}', '${to}', 60, '${o.status ?? 'confirmed'}', 70, 'card', '${o.notes ?? ''}move-tells') returning id`)
const id = make(alice.id, cs[0], '09:00', '10:00'), m = sql(`${R} insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes) values ('${id}', '${alice.id}', '${C}', '${cs[0]}', ${T} + 6, '09:00', '10:00', 'public', 'casual', 0, 7, 4, 'move-tells') returning id`)
sql(`${R} insert into booking_splits (booking_id, user_id, amount_nzd, status) values ('${id}', '${ben.id}', 20, 'pending'); insert into open_match_players (match_id, player_id, status) values ('${m}', '${alice.id}', 'accepted'), ('${m}', '${cara.id}', 'accepted')`)
const b = await chromium.launch(), post = (p, u, x) => p.evaluate(async ([v, y]) => { const r = await fetch(v, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(y) }); return { status: r.status, ...(await r.json()) } }, [u, x])
const told = who => sql(`select message from notifications where user_id = '${who}' and type like 'booking_rescheduled%' order by created_at`).split('\n').filter(Boolean), at = x => sql(`select to_char(date, 'YYYY-MM-DD') || ' ' || left(start_time::text, 5) || ' ' || court_id from bookings where id = '${x}'`)
try {
  const d = (await open(b, 'desk')).page, a = (await open(b, 'alice')).page, club = '/api/admin/reschedule-booking', mine = '/api/reschedule-booking'
  const r = await post(d, club, { bookingId: id, newCourtId: cs[2], newStartTime: '12:00' })
  ok('The club moves a game to another court and time', r.success === true && r.told === 3 && at(id) === `${day(6)} 12:00 ${cs[2]}`, JSON.stringify(r))
  ok('…the booker, the friend sharing the cost and the player who joined are each told once', [alice, ben, cara].every(p => told(p.id).length === 1), JSON.stringify([alice, ben, cara].map(p => told(p.id))))
  ok('…in plain words: where to, and what it was', /^The club moved your game: Court 3, .+ at 12:00 pm \(was Court 1, 9:00 am\)\.$/.test(told(alice.id)[0] ?? ''), told(alice.id)[0])
  ok('…and the Play page shows the new time and court', sql(`select left(start_time::text, 5) || ' ' || left(end_time::text, 5) || ' ' || court_id from open_matches where id = '${m}'`) === `12:00 13:00 ${cs[2]}`)
  const night = await post(d, club, { bookingId: id, newStartTime: '03:00' }), late = await post(d, club, { bookingId: id, newStartTime: '21:30' })
  ok('Outside opening hours: refused, with the hours', night.status === 400 && /open 7:00 am/.test(night.error) && late.status === 400 && told(alice.id).length === 1, JSON.stringify([night, late]))
  // A week later, so the same weekday and price: an unpaid game can't move to a dearer day (a Friday to a Saturday).
  const p1 = await post(a, mine, { bookingId: id, newDate: day(13), newStartTime: '15:00' })
  ok('The player moves it: the others are told, not the person who moved it', p1.success === true && told(alice.id).length === 1 && told(ben.id).length === 2 && told(cara.id).length === 2 && /^Your game moved: Court 3, .+ at 3:00 pm \(was .+ at 12:00 pm\)\.$/.test(told(ben.id)[1] ?? ''), JSON.stringify([p1, told(ben.id)]))
  ok('…the Play page follows to the new day', sql(`select to_char(date, 'YYYY-MM-DD') || ' ' || left(start_time::text, 5) from open_matches where id = '${m}'`) === `${day(13)} 15:00`)
  const p2 = await post(a, mine, { bookingId: id, newDate: day(7), newStartTime: '03:00' }), p3 = await post(a, mine, { bookingId: id, newDate: day(7), newStartTime: 'soon' })
  ok('A player can\'t move to 3 am, or to nonsense', p2.status === 400 && p3.status === 400, JSON.stringify([p2, p3]))
  const block = make(desk, cs[1], '10:00', '11:00', { status: 'blocked' }), br = await post(d, club, { bookingId: block, newStartTime: '11:00' }); ok('Blocked time moves and tells nobody', br.success === true && br.told === 0 && told(desk).length === 0, JSON.stringify(br))
  const other = sql(`select id from courts where is_active and venue_slug <> '${C}' order by venue_slug limit 1`), away = make(desk, other, '10:00', '11:00'), ar = await post(d, club, { bookingId: away, newStartTime: '12:00' }), xr = await post(d, club, { bookingId: id, newCourtId: other })
  ok('Not at a club they don\'t run, and not onto another club\'s court', ar.status === 404 && xr.status === 400 && at(away).includes('10:00'), JSON.stringify([ar, xr]))
} finally { wipe() }
await done(b)
