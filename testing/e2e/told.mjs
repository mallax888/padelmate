// Everyone a change matters to hears about it in the app, and a tap opens the right place: the club cancels a game, and
// someone asks to join an open game and gets a yes or a no.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`), uuid = s => s.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' order by name limit 1`), name = sql(`select name from courts where id = '${court}'`)
const clean = () => sql(`delete from notifications where user_id in ('${PEOPLE.alice.id}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}') and split_part(type, ':', 1) in ('booking_cancelled', 'join_request', 'join_accepted', 'join_declined', 'match_full'); delete from open_matches where notes = 'told-test'; delete from bookings where notes = 'told-test'`)
clean()
const book = (who, n, h, how = `'membership_allowance', null`) => uuid(sql(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${PEOPLE[who].id}', '${court}', '${day(n)}', '${h}:00', '${h + 1}:00', 60, 'confirmed', 120, ${how}, 'told-test') returning id`))
const last = (who, type) => { const [t, m] = sql(`select type || '|' || message from notifications where user_id = '${PEOPLE[who].id}' and type like '${type}%' order by created_at desc limit 1`).split('|'); return { t, m: m ?? '' } }
const b = await chromium.launch()
const post = (p, url, body) => p.evaluate(async ([u, x]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return r.status }, [url, body])

const G = book('alice', 11, 9, `'card', 'pi_told_1'`)
const d = (await open(b, 'desk')).page
ok('The club cancels a game', await post(d, '/api/admin/cancel-booking', { bookingId: G }) === 200)
let n = last('alice', 'booking_cancelled')
ok('…the person who booked it is told, with the day, time, court and money', /^The club cancelled your game on .+ at 9:00 am \(.+\)\. You\u2019re being refunded in full\.$/.test(n.m) && n.m.includes(name), n.m)
ok('…once', sql(`select count(*) from notifications where user_id = '${PEOPLE.alice.id}' and type like 'booking_cancelled%'`) === '1')
const F = book('cara', 11, 13); await post(d, '/api/admin/cancel-booking', { bookingId: F })
ok('…and with nothing paid, that there is nothing to pay', /There\u2019s nothing to pay\.$/.test(last('cara', 'booking_cancelled').m), last('cara', 'booking_cancelled').m)
const W = book('desk', 11, 11)
await post(d, '/api/admin/cancel-booking', { bookingId: W })
ok('…and nobody is told about their own cancelling', sql(`select count(*) from notifications where user_id = '${PEOPLE.desk.id}' and type like 'booking_cancelled%'`) === '0')

const O = book('alice', 12, 10)
const M = uuid(sql(`insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, status, notes) values ('${O}', '${PEOPLE.alice.id}', 'auckland-takapuna', '${court}', '${day(12)}', '10:00', '11:00', 'public', 'casual', 0, 7, 4, 'open', 'told-test') returning id`))
const seat = (who, status) => sql(`insert into open_match_players (match_id, player_id, status) values ('${M}', '${PEOPLE[who].id}', '${status}')`)
seat('alice', 'accepted'); seat('ben', 'pending')
const bp = (await open(b, 'ben')).page, ap = (await open(b, 'alice')).page
ok('Ben asks to join', await post(bp, '/api/notify-join-request', { matchId: M }) === 200)
n = last('alice', 'join_request')
ok('…Alice is told who and which game', /asked to join your game: .+ at 10:00 am\. Say yes or no\.$/.test(n.m) && n.t === `join_request:/find-a-game?game=${M}`, JSON.stringify(n))
await visit(ap, `/find-a-game?game=${M}`); ok('…and a tap opens that game', await ap.locator(`#game-${M}`).waitFor({ timeout: 8000 }).then(() => true, () => false))
sql(`update open_match_players set status = 'accepted' where match_id = '${M}' and player_id = '${PEOPLE.ben.id}'`)
await post(ap, '/api/notify-join-response', { matchId: M, playerId: PEOPLE.ben.id })
n = last('ben', 'join_accepted')
ok('Alice says yes: Ben is told, with a way into the chat', /^You\u2019re in the game: .+ at 10:00 am\. Say hi in the chat\.$/.test(n.m) && n.t === `join_accepted:/chat/${O}`, JSON.stringify(n))
await visit(bp, `/chat/${O}`); ok('…which opens for him', !/not found|can\u2019t|only for/i.test(await bp.locator('main').innerText()) && bp.url().includes(`/chat/${O}`), bp.url())
seat('cara', 'declined'); await post(ap, '/api/notify-join-response', { matchId: M, playerId: PEOPLE.cara.id })
n = last('cara', 'join_declined'); ok('A no is told kindly, and opens Play', /wasn\u2019t accepted\. There may be another game open on Play\.$/.test(n.m) && n.t === 'join_declined:/find-a-game', JSON.stringify(n))
sql(`update open_match_players set status = 'accepted' where match_id = '${M}' and player_id = '${PEOPLE.cara.id}'; update open_matches set status = 'full' where id = '${M}'; update notifications set created_at = now() - interval '1 hour' where type like 'join_accepted%' and user_id = '${PEOPLE.ben.id}'`)
await post(ap, '/api/notify-match-full', { matchId: M })
ok('The game fills up: the others are told, not the one who filled it', last('ben', 'match_full').t === `match_full:/chat/${O}` && !last('alice', 'match_full').m, last('ben', 'match_full').m)
clean()
await done(b)
