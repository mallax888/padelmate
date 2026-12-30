// Find me a game, end to end: a player taps when they're free; three more at a similar level do the same; a court
// is held as a split booking and all four are told; paying your share says you're in; when all four have paid it's
// "Game on" (chat says so). Someone who can't make it calls the game off kindly, the court is let go and the others
// go back to looking.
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
const save = (page, date, part) => page.request.post(`${BASE}/api/find-game`, { data: { action: 'save', venues: ['auckland-takapuna'], kind: 'friendly', slots: [{ date, part }] } }).then(r => r.json())

const b = await chromium.launch()
const a = await open(b, 'alice', devices['iPhone 13']); const p = a.page
const ben = await open(b, 'ben'); const cara = await open(b, 'cara')

// 1. Alice starts from Open play.
await visit(p, '/find-a-game')
ok('Open play: the Find me a game card is at the top', await p.locator('[data-testid=fmg-card][data-state=none]').count() === 1)
await p.locator('[data-testid=fmg-card]').click(); await p.waitForURL(u => u.pathname === '/find-a-game/me'); await p.waitForSelector('[data-testid=fmg-form]')
ok('Find me a game: the week grid, clubs and Friendly/Competitive', await p.locator('[data-testid=fmg-cell]').count() === 21 && await p.locator('[data-testid=fmg-clubs] button[aria-pressed=true]').count() >= 1)
{
  const more = p.locator('[data-testid=fmg-more-clubs]')
  if (await more.count()) {
    await more.click(); await p.waitForSelector('[data-testid=fmg-club-sheet]')
    const all = await p.locator('[data-testid=fmg-sheet-club]').count()
    await p.fill('[data-testid=fmg-club-search]', 'zzzz'); const none = await p.locator('[data-testid=fmg-sheet-club]').count()
    await p.fill('[data-testid=fmg-club-search]', ''); await p.click('[data-testid=fmg-club-done]')
    ok('More clubs: a search sheet with every club that filters as you type', all > 4 && none === 0 && await p.locator('[data-testid=fmg-club-sheet]').count() === 0)
  }
  ok('Friendly and Competitive are two cards, Friendly picked', await p.locator('[data-testid=fmg-kind-friendly][aria-checked=true]').count() === 1 && await p.locator('[data-testid=fmg-kind-competitive][aria-checked=false]').count() === 1)
}
ok('…the button waits until a time is tapped', await p.locator('[data-testid=fmg-go]').isDisabled())
await p.locator(`[data-testid=fmg-cell][aria-label="${D1} Morning"]`).click()
ok('…tapping a time ticks it', await p.locator(`[data-testid=fmg-cell][aria-label="${D1} Morning"][aria-pressed=true]`).count() === 1 && /1 time/.test(await p.locator('[data-testid=fmg-summary]').innerText()))
await p.locator('[data-testid=fmg-go]').click(); await p.waitForSelector('[data-testid=fmg-looking]')
ok('"We\'re on it" with her time', /We.re on it/.test(await p.locator('[data-testid=fmg-looking]').innerText()) && await p.locator('[data-testid=fmg-change]').count() === 1)

// 2. Ben and Cara look at the same time; Alice sees them counted.
ok('Ben and Cara say when they\'re free', (await save(ben.page, D1, 'morning')).ok && (await save(cara.page, D1, 'morning')).ok)
await p.reload(); await p.waitForSelector('[data-testid=fmg-looking]')
ok('…Alice sees "2 players at your level are free"', /^2/.test((await p.locator('[data-testid=fmg-others]').innerText()).trim()))

// 3. Dave makes four: the next run finds the game, holds a court and tells everyone.
sql(`insert into game_requests (user_id, venues, slots, kind, level) values ('${DAVE}', '{auckland-takapuna}', '[{"date":"${D1}","part":"morning"}]', 'friendly', 3.4)`)
const run = await cron()
ok('The scheduled job finds the game', run?.findGame?.made === 1, JSON.stringify(run?.findGame))
const match = sql(`select id from game_matches where id in (select match_id from game_match_players where user_id = '${PEOPLE.alice.id}') and status = 'offered'`)
const bk = sql(`select booking_id from game_matches where id = '${match}'`)
ok('A court is held as a split booking: the earliest asker books, three shares owed', sql(`select status || ':' || (pay_by is not null) || ':' || user_id from bookings where id = '${bk}'`) === `confirmed:true:${PEOPLE.alice.id}`
  && sql(`select count(*) from booking_splits where booking_id = '${bk}' and status = 'pending'`) === '3')
ok('…the game is in the morning they all picked', sql(`select date || ' ' || (start_time < '12:00') from game_matches where id = '${match}'`) === `${D1} true`)
ok('All four are told "Game found!"', sql(`select count(distinct user_id) from notifications where type = 'game:${match}' and message like 'Game found!%'`) === '4')
await visit(p, '/find-a-game')
ok('Open play card now says the game is ready', await p.locator('[data-testid=fmg-card][data-state=offered]').count() === 1)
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

// 5. Another game; Ben can't make it: it's off, the court is let go, the others keep looking.
for (const pg of [a.page, ben.page, cara.page]) await save(pg, D2, 'evening')
sql(`insert into game_requests (user_id, venues, slots, kind, level) values ('${DAVE}', '{auckland-takapuna}', '[{"date":"${D2}","part":"evening"}]', 'friendly', 3.4)`)
await cron()
const m2 = sql(`select id from game_matches where status = 'offered' and id in (select match_id from game_match_players where user_id = '${PEOPLE.ben.id}')`)
const bk2 = sql(`select booking_id from game_matches where id = '${m2}'`)
ok('A second game is found for the evening', !!m2 && !!bk2)
const outRes = await ben.page.request.post(`${BASE}/api/find-game`, { data: { action: 'out', matchId: m2 } }).then(r => r.json())
ok('Ben: "I can\'t make this one"', outRes.ok === true)
ok('…the game is off and the court is let go', sql(`select status from game_matches where id = '${m2}'`) === 'fell_through' && sql(`select status from bookings where id = '${bk2}'`) === 'cancelled')
ok('…Alice, Cara and Dave are looking again', sql(`select count(*) from game_requests where user_id in ('${PEOPLE.alice.id}','${PEOPLE.cara.id}','${DAVE}') and status = 'looking'`) === '3')
ok('…Ben stops looking at that time (it was his only one)', sql(`select status from game_requests where user_id = '${PEOPLE.ben.id}' order by updated_at desc limit 1`) === 'stopped')
ok('…and the others are told kindly', sql(`select count(*) from notifications where type = 'game:${m2}' and message like '%is off%still looking for you%'`) === '3')
await visit(p, `/find-a-game/match/${m2}`); await p.waitForSelector('[data-testid=fmg-match]')
ok('The game page says it\'s off, with "We\'re still looking for you"', await p.locator('[data-testid=fmg-match][data-status=fell_through]').count() === 1 && await p.locator('[data-testid=fmg-keep-looking]').count() === 1)

// 6. Stop looking; strangers can't open someone else's game.
await visit(p, '/find-a-game/me'); await p.waitForSelector('[data-testid=fmg-looking]')
await p.locator('[data-testid=fmg-stop]').click(); await p.waitForSelector('[data-testid=ask]')
ok('Stop looking asks in the app\'s own pop-up', /Stop looking for a game\?/.test(await p.locator('[data-testid=ask]').innerText()))
await p.click('[data-testid=sheet-action]'); await p.waitForSelector('[data-testid=fmg-form]')
ok('Stop looking goes back to the grid', sql(`select count(*) from game_requests where user_id = '${PEOPLE.alice.id}' and status = 'looking'`) === '0')
const own = await open(b, 'owner')
const peek = await own.page.request.get(`${BASE}/api/find-game?match=${match}`)
ok('Someone not in the game can\'t see it', peek.status() === 404)
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))

clean()
sql(`delete from game_chat_messages where booking_id in (select id from bookings where user_id = '${DAVE}'); delete from profiles where id = '${DAVE}'; delete from auth.users where id = '${DAVE}'`)
await done(b)
