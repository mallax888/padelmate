// Play lists the open games; the app no longer matches players by the times they're free. A game it had already found
// carries on: all four pay and it's "Game on", or someone can't make it and it's called off with the court let go.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const DAVE = 'a0000000-0000-0000-0000-0000000000f1'
const ids = [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id, DAVE]
const inList = ids.map(i => `'${i}'`).join(',')
const nz = days => new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(Date.now() + days * 864e5)
const D1 = nz(2), D2 = nz(3)
const clean = () => sql(`delete from booking_splits where booking_id in (select id from bookings where notes = 'Find me a game' and user_id in (${inList}));
  delete from game_chat_messages where booking_id in (select id from bookings where notes = 'Find me a game' and user_id in (${inList}));
  delete from bookings where notes = 'Find me a game' and user_id in (${inList});
  delete from game_match_players where user_id in (${inList}); delete from game_matches where id not in (select match_id from game_match_players);
  delete from game_requests where user_id in (${inList}); delete from notifications where user_id in (${inList}) and type like 'game:%'`)
clean()
sql(`delete from profiles where id = '${DAVE}'; delete from auth.users where id = '${DAVE}'`)
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('${DAVE}', 'dave@test.nz', 'pw12345678', '{"full_name":"Dave Fourth"}')`)
sql(`update profiles set full_name = 'Dave Fourth', email = 'dave@test.nz', onboarding_completed = true, skill_rating = 3.4 where id = '${DAVE}';
  update profiles set skill_rating = 3.0 where id = '${PEOPLE.alice.id}'; update profiles set skill_rating = 3.5 where id = '${PEOPLE.ben.id}'; update profiles set skill_rating = 3.2 where id = '${PEOPLE.cara.id}'`)
const cron = () => fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json())
// A game found before matching was switched off: a held court, a booker and three shares.
const found = (date, start, end) => {
  const id = q => sql('set session_replication_role = replica; ' + q).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
  const court = sql(`select id from courts c where venue_slug = 'auckland-takapuna' and is_active and type not like 'Lesson%' and not exists (select 1 from bookings b where b.court_id = c.id and b.date = '${date}' and b.status <> 'cancelled' and b.start_time < '${end}' and b.end_time > '${start}') order by name limit 1`)
  const bk = id(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, share_deadline_exempt, pay_by) values ('${ids[0]}', '${court}', '${date}', '${start}', '${end}', 90, 'confirmed', 120, 'card', 'Find me a game', true, now() + interval '2 hours') returning id`)
  for (const u of ids.slice(1)) sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${bk}', '${ids[0]}', '${u}', 30, 'pending')`)
  const m = id(`insert into game_matches (booking_id, venue_slug, court_id, date, start_time, part, kind, hold_until) values ('${bk}', 'auckland-takapuna', '${court}', '${date}', '${start}', 'morning', 'friendly', now() + interval '2 hours') returning id`)
  for (const u of ids) { const r = id(`insert into game_requests (user_id, venues, slots, kind, level, status, match_id) values ('${u}', '{auckland-takapuna}', '[{"date":"${date}","part":"morning"}]', 'friendly', 3.3, 'offered', '${m}') returning id`); sql(`insert into game_match_players (match_id, user_id, request_id) values ('${m}', '${u}', '${r}')`) }
  return [m, bk]
}

const b = await chromium.launch()
const a = await open(b, 'alice', devices['iPhone 13']); const p = a.page
const ben = await open(b, 'ben')

// 1. Looking is switched off.
sql(`insert into game_requests (user_id, venues, slots, kind, level) values ('${PEOPLE.ben.id}', '{auckland-takapuna}', '[{"date":"${D1}","part":"morning"}]', 'friendly', 3.4)`)
await visit(p, '/find-a-game/me')
ok('The page for tapping your free times now opens Play', new URL(p.url()).pathname === '/find-a-game' && await p.locator('[data-testid=play-hero]').count() === 1, p.url())
ok('Play has one thing to tap up top: Start a game', await p.locator('[data-testid=play-hero] a:visible').count() === 1 && await p.locator('[data-testid=play-hero] a:visible').getAttribute('href') === '/book?open=1')
const late = await p.request.post(`${BASE}/api/find-game`, { data: { action: 'save', venues: ['auckland-takapuna'], kind: 'friendly', slots: [{ date: D1, part: 'morning' }] } })
ok('An old page still open is told, kindly', late.status() === 410 && /Join an open game/.test((await late.json()).error))
await cron()
ok('Anyone still down as looking is stopped, and no court is held for them', sql(`select status from game_requests where user_id = '${PEOPLE.ben.id}'`) === 'stopped' && sql(`select count(*) from bookings where notes = 'Find me a game' and user_id in (${inList})`) === '0')

// 2. A game already found.
const [match, bk] = found(D1, '09:30', '11:00')
await visit(p, '/find-a-game')
ok('A game already found: Play still says it is ready', await p.locator('[data-testid=fmg-card][data-state=offered]').count() === 1)
await p.locator('[data-testid=fmg-card]').click(); await p.waitForURL(u => u.pathname === `/find-a-game/match/${match}`); await p.waitForSelector('[data-testid=fmg-match]')
ok('Game found!: four players, Alice\'s turn', await p.locator('[data-testid=fmg-player]').count() === 4 && /Your turn/.test(await p.locator('[data-testid=fmg-players]').innerText()))
ok(`…the blue "I'm in · Pay" button with her share`, /I.m in · Pay\s*\$\d+\.\d\d/i.test(await p.locator('[data-testid=fmg-pay]').innerText()), await p.locator('[data-testid=fmg-pay]').innerText())
ok('…and how long the court is held', /0 of 4 in · court held until/.test(await p.locator('[data-testid=fmg-hold]').innerText()))
const req = p.waitForRequest(r => r.url().includes('/api/create-checkout'))
await p.route('**/api/create-checkout', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'test stop' }) }))
await p.locator('[data-testid=fmg-pay]').click()
const body = JSON.parse((await req).postData() ?? '{}')
ok('Paying opens her share of this booking, and comes back to this game', body.bookingId === bk && body.returnTo === `/find-a-game/match/${match}`, JSON.stringify(body))
await p.unroute('**/api/create-checkout')

// 4. Everyone pays (as Stripe would record it): Game on.
sql(`update bookings set stripe_payment_id = 'pi_fmg_test', payment_method = 'card' where id = '${bk}'; update booking_splits set status = 'paid' where booking_id = '${bk}' and user_id <> '${DAVE}'`)
await p.reload(); await p.waitForSelector('[data-testid=fmg-match]')
ok('Three of four in: still waiting for the last one', /3 of 4 in/.test(await p.locator('[data-testid=fmg-hold]').innerText()) && await p.locator('[data-testid=fmg-youre-in]').count() === 1)
sql(`update booking_splits set status = 'paid' where booking_id = '${bk}' and user_id = '${DAVE}'`)
await p.reload(); await p.waitForSelector('[data-testid=fmg-match][data-status=booked]', { timeout: 10000 }).catch(() => {})
ok('All four paid: "Game on!"', await p.locator('[data-testid=fmg-match][data-status=booked]').count() === 1 && /Game on!/.test(await p.locator('[data-testid=fmg-match]').innerText()))
ok('…with a button to say hi in the chat', await p.locator(`[data-testid=fmg-chat][href="/chat/${bk}"]`).count() === 1)
ok('…the chat says so', sql(`select count(*) from game_chat_messages where booking_id = '${bk}' and body like 'Game on!%'`) === '1')
ok('…and everyone is told', sql(`select count(distinct user_id) from notifications where type = 'game:${match}' and message like 'Game on!%'`) === '4')
ok('…their requests are done', sql(`select count(*) from game_requests where match_id = '${match}' and status = 'matched'`) === '4')

// 5. Another game; Ben can't make it: it's off and the court is let go.
const [m2, bk2] = found(D2, '09:30', '11:00')
const outRes = await ben.page.request.post(`${BASE}/api/find-game`, { data: { action: 'out', matchId: m2 } }).then(r => r.json())
ok('Ben: "I can\'t make this one"', outRes.ok === true)
ok('…the game is off and the court is let go', sql(`select status from game_matches where id = '${m2}'`) === 'fell_through' && sql(`select status from bookings where id = '${bk2}'`) === 'cancelled')
ok('…nobody is left waiting', sql(`select count(*) from game_requests where user_id in (${inList}) and status in ('looking', 'offered')`) === '0')
ok('…and the others are told kindly', sql(`select count(*) from notifications where type = 'game:${m2}' and message like '%is off%another game open on Play%'`) === '3')
await visit(p, `/find-a-game/match/${m2}`); await p.waitForSelector('[data-testid=fmg-match]')
ok("The game page says it's off, and points to the open games", await p.locator('[data-testid=fmg-match][data-status=fell_through]').count() === 1 && await p.locator('[data-testid=fmg-keep-looking]').getAttribute('href') === '/find-a-game')

// 6. A hold that runs out; strangers can't open someone else's game.
const [m3, bk3] = found(D2, '14:00', '15:30'); sql(`update game_matches set hold_until = now() - interval '1 minute' where id = '${m3}'`); await cron()
ok('A hold that runs out is let go', sql(`select status from game_matches where id = '${m3}'`) === 'fell_through' && sql(`select status from bookings where id = '${bk3}'`) === 'cancelled')
const own = await open(b, 'owner')
const peek = await own.page.request.get(`${BASE}/api/find-game?match=${match}`)
ok('Someone not in the game can\'t see it', peek.status() === 404)
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))

clean()
sql(`delete from game_chat_messages where booking_id in (select id from bookings where user_id = '${DAVE}'); delete from profiles where id = '${DAVE}'; delete from auth.users where id = '${DAVE}'`)
await done(b)
