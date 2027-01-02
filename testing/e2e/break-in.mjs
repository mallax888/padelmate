// Break-in: a player who isn't in the game, a manager of a different club and someone not signed in try every newer action
// on Alice's game, chat, rackets, Ball Boy report and results. Nothing private may come back and nothing may change.
import { ok, done, BASE, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q], { maxBuffer: 1e8 }).toString().trim().split('\n').filter(x => x !== 'SET' && !/^(INSERT|UPDATE|DELETE) /.test(x)).join('\n')
const R = 'set session_replication_role = replica;', C = 'auckland-takapuna', A = PEOPLE.alice.id, B = PEOPLE.ben.id, X = PEOPLE.cara.id
const anon = fs.readFileSync('.env.local', 'utf8').match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=(.*)/)[1]
const login = async email => { const s = await (await fetch('http://localhost:54321/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'pw12345678' }) })).json()
  const v = 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64url'), parts = v.match(/.{1,3180}/g)
  return { id: s.user.id, token: s.access_token, cookie: parts.length === 1 ? `sb-localhost-auth-token=${v}` : parts.map((x, i) => `sb-localhost-auth-token.${i}=${x}`).join('; ') } }
// A manager of another club.
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('a0000000-0000-0000-0000-0000000000f1', 'other@test.nz', 'pw12345678', '{"full_name":"Otto Otherclub"}') on conflict do nothing`)
sql(`${R} insert into profiles (id, email, full_name) values ('a0000000-0000-0000-0000-0000000000f1', 'other@test.nz', 'Otto Otherclub') on conflict (id) do nothing; update profiles set role = 'staff', managed_venue_slug = 'auckland-albany', onboarding_completed = true where id = 'a0000000-0000-0000-0000-0000000000f1'`)
const courts = sql(`select id from courts where venue_slug = '${C}' order by name`).split('\n'), alb = sql(`select id from courts where venue_slug = 'auckland-albany' order by name limit 1`)
const mk = (day, st, en, extra = '') => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${A}', '${courts[3]}', current_date + ${day}, '${st}', '${en}', 60, 'confirmed', 70, 'card', 'pi_brk_${day}', 'SECRETNOTE') returning id`)
const next = mk(8, '18:00', '19:00'), played = mk(-1, '10:00', '11:00')
for (const g of [next, played]) sql(`${R} insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${g}', '${A}', '${B}', 17.5, 'paid')`)
const hire = sql(`${R} insert into booking_hires (booking_id, user_id, venue_slug, rackets, balls, amount, currency, status) values ('${next}', '${A}', '${C}', 2, 0, 10, 'nzd', 'paid') returning id`)
const [alice, cara, otto, ben, desk] = await Promise.all([PEOPLE.alice.email, PEOPLE.cara.email, 'other@test.nz', PEOPLE.ben.email, PEOPLE.desk.email].map(login))
const call = async (w, path, body, method = body ? 'POST' : 'GET') => { const r = await fetch(BASE + path, { method, redirect: 'manual', headers: { ...(w ? { cookie: w.cookie } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return { s: r.status, t, loc: r.headers.get('location') ?? '' } }
// Alice's own chat, Ball Boy job and result, made the normal way.
const said = await call(alice, `/api/chat/${next}`, { text: 'SECRETCHAT court 4 at 6' })
const msg = sql(`select id from game_chat_messages where booking_id = '${next}' order by created_at desc limit 1`)
const job0 = await call(alice, '/api/ball-boy', { venueSlug: C, kind: 'fix', what: 'other', courtId: courts[0], body: 'SECRETJOB light is out', urgent: false })
const jobId = sql(`select id from ball_boy_jobs order by created_at desc limit 1`)
const claimId = sql(`${R} insert into result_claims (booking_id, team1, team2, sets, winner_team, claimed_by) values ('${mk(-2, '10:00', '11:00')}', array['${A}']::uuid[], array['${B}']::uuid[], '[]', 1, '${A}') returning id`)
ok('Set up: a game with a chat, rackets, a Ball Boy report and a result waiting', said.s === 200 && !!msg && job0.s === 200 && !!hire && !!claimId, `${said.s} ${job0.t.slice(0, 90)}`)
const TABLES = sql(`select string_agg(tablename, ' ') from pg_tables where schemaname = 'public'`).split(' ')
const snap = () => Object.fromEntries(TABLES.map(t => [t, sql(`select coalesce(md5(string_agg(x::text, '|' order by x::text)), '-') from public."${t}" x`)]))
const SECRET = [/SECRETNOTE/, /SECRETCHAT/, /SECRETJOB/, /alice@test\.nz/, /021 555 0003/, /ben@test\.nz/, /021 555 0004/, /pi_brk/]
const T = [
  ['open her receipt', c => call(c, `/api/receipt?booking=${next}`)],
  ['read her chat', c => call(c, `/api/chat/${next}`)], ['write in her chat', c => call(c, `/api/chat/${next}`, { text: 'hi' })],
  ['mute her chat', c => call(c, `/api/chat/${next}`, { action: 'mute' }, 'PATCH')], ['put her game on Open play', c => call(c, `/api/chat/${next}`, { action: 'fourth' }, 'PATCH')], ['ask her group for a rematch', c => call(c, `/api/chat/${next}`, { action: 'rematch' }, 'PATCH')],
  ['edit her message', c => call(c, '/api/chat/message', { id: msg, action: 'edit', text: 'changed' })], ['delete her message', c => call(c, '/api/chat/message', { id: msg, action: 'delete' })], ['report a chat they are not in', c => call(c, '/api/chat/message', { id: msg, action: 'report' })],
  ['count her unread', c => call(c, `/api/chat/unread?ids=${next}`)],
  ['add rackets to her game', c => call(c, '/api/hire', { bookingId: next, rackets: 1, balls: 0 })], ['mark her rackets handed out', c => call(c, '/api/hire/desk', { venueSlug: C, hireId: hire, action: 'out' })], ['…saying it is their own club', c => call(c, '/api/hire/desk', { venueSlug: 'auckland-albany', hireId: hire, action: 'out' })],
  ['see times to move her game', c => call(c, `/api/reschedule-booking?bookingId=${next}&date=2027-01-10`)], ['move her game', c => call(c, '/api/reschedule-booking', { bookingId: next, newDate: '2027-01-12', newStartTime: '12:00', newCourtId: courts[1], agreedCents: 0 })],
  ['move it as the club', c => call(c, '/api/admin/reschedule-booking', { bookingId: next, newDate: '2027-01-12', newStartTime: '12:00', newCourtId: courts[1] })], ['pull it to another club', c => call(c, '/api/admin/reschedule-booking', { bookingId: next, newDate: '2027-01-12', newStartTime: '12:00', newCourtId: alb })],
  ['cancel her game', c => call(c, '/api/cancel-booking', { bookingId: next })], ['cancel it as the club', c => call(c, '/api/admin/cancel-booking', { bookingId: next })],
  ['check her in', c => call(c, '/api/admin/check-in', { bookingId: next, arrived: true })], ['mark her a no-show', c => call(c, '/api/admin/booking-no-show', { bookingId: played, noShow: true })],
  ['see who is in her game', c => call(c, `/api/admin/booking-roster?bookingId=${next}`)], ['chase her friends for money', c => call(c, '/api/admin/remind-shares', { id: next })], ['swap a player in her game', c => call(c, '/api/admin/replace-player', { type: 'split', rowId: sql(`select id from booking_splits where booking_id = '${next}' limit 1`), newPlayerId: X })],
  ['add an invite seat to her game', c => call(c, '/api/invites/seat', { bookingId: next })], ['make invite links for her game', c => call(c, '/api/invites/create', { bookingId: next, count: 1, totalSeats: 4 })],
  ['cover shares on her game', c => call(c, '/api/split-cover', { bookingId: next })], ['use the rain move on her game', c => call(c, '/api/rain', { bookingId: next, action: 'keep' })],
  ['pay for her game', c => call(c, '/api/create-checkout', { bookingId: next, courtName: 'x', date: 'x', time: 'x' })],
  ['read her Ball Boy report', c => call(c, `/ball-boy/${jobId}`)], ['add to her Ball Boy report', c => call(c, '/api/ball-boy', { jobId, body: 'mine now' })], ['open the job as the club', c => call(c, `/api/admin/ball-boy?job=${jobId}`)], ['close the job as the club', c => call(c, '/api/admin/ball-boy', { job: jobId, act: 'done', reply: 'x' })],
  ['send in the score of a game they were not in', c => call(c, '/api/results', { bookingId: played, team1: [X, B], team2: [A, PEOPLE.desk.id], winnerTeam: 1, sets: [{ t1: 6, t2: 0 }] })], ['say yes to a result for a game they were not in', c => call(c, '/api/results', { id: claimId, yes: true }, 'PATCH')], ['skip her game', c => call(c, '/api/results', { bookingId: played, skip: true })],
  ['read the club numbers', c => call(c, `/api/admin/numbers?venue=${C}&format=csv`)], ['read the club contacts', c => call(c, `/api/admin/contacts?venue=${C}`)], ['read the members list', c => call(c, `/api/admin/members?venue=${C}`)], ['message the club’s players', c => call(c, '/api/admin/message-players', { venueSlug: C, segment: 'all', message: 'hello', subject: 'x' })],
  ['change racket prices', c => call(c, '/api/admin/hire', { venueSlug: C, enabled: true, racketPrice: 1, racketStock: 99, ballsPrice: 1 })], ['change the cancellation rule', c => call(c, '/api/admin/cancellation-rule', { venueSlug: C, freeHours: 0, after: 'none' })], ['set the budget', c => call(c, '/api/admin/budget', { venueSlug: C, budget: { 1: 5 } })],
  ['open her booking page', c => call(c, `/mybookings?open=${next}`)], ['open the club’s Money page', c => call(c, '/admin/money')],
]
for (const [who, w] of [['Cara (a player)', cara], ['Another club’s manager', otto], ['Nobody signed in', null]]) {
  const before = snap(), leaks = [], odd = []
  for (const [name, f] of T) { const r = await f(w).catch(e => ({ s: 0, t: String(e), loc: '' })); if (SECRET.some(x => x.test(r.t))) leaks.push(`${name} (${r.s}): ${r.t.match(/.{0,60}(SECRET\w+|alice@test|021 555 000\d|ben@test|pi_brk).{0,30}/)?.[0]}`)
    if (r.s === 200 && !/^\/|page/.test(name)) odd.push(`${name}: ${r.t.slice(0, 110).replace(/\s+/g, ' ')}`); if (r.s >= 500) odd.push(`${name}: ${r.s} ${r.t.slice(0, 90)}`) }
  const after = snap(), changed = TABLES.filter(t => before[t] !== after[t])
  const counted = await call(w, `/api/chat/unread?ids=${next}`); ok(`${who}: can’t tell how busy her chat is`, !/":\d/.test(counted.t), counted.t)
  ok(`${who}: ${T.length} tries, nothing private comes back`, leaks.length === 0, '\n   ' + leaks.join('\n   ')); ok(`${who}: …and nothing in the database changes`, changed.length === 0, changed.join(', '))
  if (odd.some(o => /: 5\d\d /.test(o))) ok(`${who}: …and nothing crashes`, false, odd.join('\n   '))
}
// Straight to the database, past the app: the newest tables give nothing and take nothing.
const NEW = ['result_claims', 'result_skips', 'club_hire', 'booking_hires', 'ball_boy_jobs', 'ball_boy_notes', 'ball_boy_photos', 'ball_boy_tells', 'profile_photos', 'game_chat_messages', 'game_chat_state', 'gift_cards', 'gift_card_uses', 'tournament_entries', 'wallet_packs', 'booking_changes'].filter(t => TABLES.includes(t))
const seen = [], before = snap()
for (const t of NEW) for (const [n, w] of [['Cara', cara], ['a visitor', null]]) {
  const h = { apikey: anon, 'content-type': 'application/json', prefer: 'return=representation', ...(w ? { authorization: `Bearer ${w.token}` } : {}) }, url = `http://localhost:54321/rest/v1/${t}`
  const j = await (await fetch(`${url}?select=*&limit=50`, { headers: h })).json().catch(() => null); if (Array.isArray(j) && j.length) seen.push(`${n} reads ${t} (${j.length})`)
  const col = sql(`select column_name from information_schema.columns where table_schema = 'public' and table_name = '${t}' and data_type in ('text', 'integer', 'boolean', 'timestamp with time zone') order by ordinal_position limit 1`)
  if (col) { const first = sql(`select coalesce((select to_json(x."${col}")::text from public."${t}" x limit 1), 'null')`); await fetch(`${url}?${col}=not.is.null`, { method: 'PATCH', headers: h, body: JSON.stringify({ [col]: /^-?\d+$/.test(first) ? 1 : first === 'true' ? false : 'x' }) }) }
  await fetch(`${url}?${col ?? 'id'}=not.is.null`, { method: 'DELETE', headers: h })
}
const after = snap()
ok(`Past the app: none of the ${NEW.length} newest tables can be read`, seen.length === 0, seen.join(', ')); ok('…changed or emptied', TABLES.every(t => before[t] === after[t]), TABLES.filter(t => before[t] !== after[t]).join(', '))
sql(`${R} update bookings set status = 'cancelled' where notes = 'SECRETNOTE'`) // or the tests after this one count them as games played
await done()
