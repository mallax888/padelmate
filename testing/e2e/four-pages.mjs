// Keeping score, the live leaderboard, a ladder and the game chat, used the way real people do: points called quickly on
// a slow connection, a phone that reloads, two phones on one court, a challenge nobody plays, a half-typed message.
import { execFileSync } from 'node:child_process'
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), CLUB = 'auckland-takapuna', R = 'set session_replication_role = replica;'
const idIn = t => t.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l)), { alice, ben, cara, desk } = PEOPLE
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const post = (page, url, body, method = 'POST') => page.evaluate(async ([u, x, m]) => { const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [url, body, method])
const b = await chromium.launch(), SE = { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }, all = []
const who = async (n, o = SE) => { const s = await open(b, n, o); all.push(s); return s.page }
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }

// ── Keeping score
const op = await who('owner'), ap = await who('alice'), dp = await who('desk')
await visit(op, '/tournaments')
const t = (await post(op, '/api/tournaments', { name: 'Quick Points', format: 'americano', venueSlug: CLUB, date: day(0), courtIds: ['tak-1', 'tak-2'], pointsToWin: 8, totalRounds: 1, settings: { scoring: 'both', live: true }, playerIds: [alice.id, ben.id, cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hal King'] })).j.id
await post(op, '/api/tournaments/generate', { tournamentId: t })
const live = () => op.evaluate(async i => (await fetch(`/api/tournaments/live?id=${i}`, { cache: 'no-store' })).json(), t), st = await live()
const mineC = st.courts.find(c => c.ids.some(i => sql(`select player_id from tournament_players where id = '${i}'`) === alice.id)), otherC = st.courts.find(c => c.matchId !== mineC.matchId)
const onCourt = async id => sql(`select coalesce(live_team1,0) || '-' || coalesce(live_team2,0) from tournament_matches where id = '${id}'`)
await ap.route('**/api/tournaments/live', async r => { if (r.request().method() === 'POST') await new Promise(x => setTimeout(x, 700)); await r.continue() }) // a slow connection
await visit(ap, `/tournaments/${t}/score/${mineC.matchId}`)
for (const n of [1, 1, 2]) await ap.locator(`[data-testid=tap-${n}]`).click()
ok('Score: three quick taps on a slow connection all count at once', await ap.innerText('[data-testid=score-1]') === '2' && await ap.innerText('[data-testid=score-2]') === '1')
ok('…and all three are saved', await until(async () => await onCourt(mineC.matchId) === '2-1'), await onCourt(mineC.matchId))
await ap.waitForTimeout(900); await visit(ap, `/tournaments/${t}/score/${mineC.matchId}`)
await ap.locator('[data-testid=score-undo]').click()
ok('Score: Undo still works after the phone reloads', await until(async () => await onCourt(mineC.matchId) === '2-0'), await onCourt(mineC.matchId))
await visit(dp, `/tournaments/${t}/score/${mineC.matchId}`); await dp.locator('[data-testid=tap-2]').click()
ok('Score: a second phone adds a point', await until(async () => await onCourt(mineC.matchId) === '2-1'))
await until(async () => await ap.innerText('[data-testid=score-2]') === '1'); await ap.locator('[data-testid=score-undo]').click({ force: true }); await ap.waitForTimeout(1500)
ok('…which the first phone’s Undo can’t wipe out', await onCourt(mineC.matchId) === '2-1', await onCourt(mineC.matchId))
await visit(ap, `/tournaments/${t}/score/${otherC.matchId}`)
ok('Score: another court is for watching only, and says so', await ap.isDisabled('[data-testid=tap-1]') && await ap.isVisible('[data-testid=score-watching]') && await ap.locator('[data-testid=score-undo]').count() === 0)
await visit(ap, `/tournaments/${t}/score/00000000-0000-0000-0000-000000000000`)
ok('Score: a match that is gone says so', /isn.t in the tournament/.test(await ap.innerText('main')), (await ap.innerText('main')).slice(0, 120))
await ap.goto(`${BASE}/tournaments/00000000-0000-0000-0000-000000000000/score/${mineC.matchId}`); await ap.waitForTimeout(1500)
ok('…and so does a tournament that is gone', /Could not load/.test(await ap.innerText('main')))
await visit(ap, `/tournaments/${t}/live`); await ap.locator('[data-testid=tab-rounds]').click()
const rounds = await ap.innerText('[data-testid=live-rounds]')
ok('Leaderboard: a game still going says On now, not dashes', /On now/.test(rounds) && !/– –/.test(rounds), rounds.replace(/\n/g, ' ').slice(0, 160))
await visit(dp, `/tournaments/${t}/score/${mineC.matchId}`)
for (let k = 0; k < 5; k++) await dp.locator('[data-testid=tap-1]').click()
await dp.locator('[data-testid=score-confirm]').click(); await dp.locator('[data-testid=score-waiting]').waitFor({ timeout: 8000 })
ok('Score: the last round doesn’t promise another one', /last round/.test(await dp.innerText('[data-testid=score-waiting]')) && !/Round 2/.test(await dp.innerText('[data-testid=score-waiting]')), await dp.innerText('[data-testid=score-waiting]'))

// Voice: two scores called while the first is still saving
const vp = await who('desk', { ...SE })
await vp.addInitScript(() => { class SR { start() { window.__sr = this; setTimeout(() => this.onstart?.(), 5) } stop() { setTimeout(() => this.onend?.(), 5) } } window.SpeechRecognition = SR; window.webkitSpeechRecognition = SR; window.say = x => window.__sr.onresult({ results: [[{ transcript: x }]] }) })
await vp.route('**/api/tournaments/live', async r => { if (r.request().method() === 'POST') await new Promise(x => setTimeout(x, 700)); await r.continue() })
await visit(vp, `/tournaments/${t}/score/${otherC.matchId}`)
await vp.locator('[data-testid=mode-voice]').click(); await vp.locator('[data-testid=voice-mic]').click(); await vp.waitForTimeout(150)
await vp.evaluate(() => window.say('one love')); await vp.waitForTimeout(120); await vp.evaluate(() => window.say('two one'))
ok('Voice: a score called while the last one saves is kept, not just ticked', await until(async () => await onCourt(otherC.matchId) === '2-1'), await onCourt(otherC.matchId))

// ── A ladder
const L = idIn(sql(`insert into ladders (name, venue_slug, max_challenge_gap) values ('Four Pages Ladder', '${CLUB}', 3) returning id`)), url = `/ladders/${L}`
const e = {}; [['ben', ben], ['alice', alice], ['cara', cara], ['desk', desk]].forEach(([k, p], i) => { e[k] = idIn(sql(`insert into ladder_entries (ladder_id, player_id, position) values ('${L}', '${p.id}', ${i + 1}) returning id`)) })
const bell = p => sql(`select message from notifications where user_id = '${p.id}' and type = 'ladder_challenge:/ladders/${L}' order by created_at desc limit 1`)
const bp = await who('ben'), cp = await who('cara'), row = (p, n) => p.locator('[data-testid=ladder-row]', { hasText: n })
await visit(ap, url); await row(ap, 'Ben').locator('[data-testid=challenge]').click()
ok('Ladder: a challenge tells the other player', await until(async () => /challenged you/.test(bell(ben))), bell(ben))
await visit(cp, url)
ok('Ladder: someone already in a challenge says so, with no button to fail on', await row(cp, 'Ben').locator('[data-testid=in-a-challenge]').count() === 1 && await row(cp, 'Ben').locator('[data-testid=challenge]').count() === 0)
const dup = await post(cp, '/api/ladders', { action: 'challenge', entryId: e.ben })
ok('…and the server says it in plain words', dup.s === 400 && /already in a challenge/.test(dup.j.error) && !/duplicate|constraint/i.test(dup.j.error), JSON.stringify(dup))
await ap.locator('[data-testid=take-back]').click()
ok('Ladder: an unanswered challenge can be taken back', await until(async () => sql(`select count(*) from ladder_challenges where ladder_id = '${L}' and status = 'pending'`) === '0') && await until(async () => /took back/.test(bell(ben))), bell(ben))
await ap.locator('[data-testid=take-back]').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {})
await row(ap, 'Ben').locator('[data-testid=challenge]').click(); await until(async () => sql(`select count(*) from ladder_challenges where ladder_id = '${L}' and status = 'pending'`) === '1')
await visit(bp, url); await bp.getByRole('button', { name: 'Accept' }).click()
ok('Ladder: accepting tells the challenger', await until(async () => /accepted your challenge/.test(bell(alice))), bell(alice))
await bp.locator('[data-testid=call-off]').click(); await bp.locator('[data-testid=sheet-action]').click()
ok('Ladder: an agreed match can be called off, and nobody moves', await until(async () => sql(`select count(*) from ladder_challenges where ladder_id = '${L}' and status in ('pending', 'accepted')`) === '0') && sql(`select position from ladder_entries where id = '${e.ben}'`) === '1' && await until(async () => /called off/.test(bell(alice))), bell(alice))
const c2 = await post(ap, '/api/ladders', { action: 'challenge', entryId: e.ben }), cid = sql(`select id from ladder_challenges where ladder_id = '${L}' and status = 'pending'`)
const cheek = await post(cp, '/api/ladders', { action: 'cancel', challengeId: cid })
ok('Ladder: nobody else can call off your challenge', c2.s === 200 && cheek.s === 403 && sql(`select status from ladder_challenges where id = '${cid}'`) === 'pending', JSON.stringify(cheek))
await post(bp, '/api/ladders', { action: 'accept', challengeId: cid })
await post(ap, '/api/ladders', { action: 'result', challengeId: cid, winnerEntryId: e.alice, score: '6-4 6-3' })
ok('Ladder: the result moves the winner up and tells the other player', sql(`select position from ladder_entries where id = '${e.alice}'`) === '1' && /Alice won, 6-4 6-3/.test(bell(ben)), bell(ben))
sql(`update ladders set status = 'archived' where id = '${L}'`)
const late = await post(cp, '/api/ladders', { action: 'challenge', entryId: e.ben }); await visit(cp, url)
ok('Ladder: a finished ladder takes no more challenges', late.s === 400 && /finished/.test(late.j.error) && await cp.locator('[data-testid=challenge]').count() === 0)

// ── Game chat
const court = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1`)
const game = (d, h, st2 = 'confirmed') => { const id = idIn(sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${alice.id}', '${court}', '${day(d)}', '${h}:00', '${h}:30', 30, '${st2}', 80, 'card', 'four-pages') returning id`)); for (const p of [ben, cara]) sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${alice.id}', '${p.id}', 20, 'paid')`); return id }
const g = game(9, '06'), box = ap.locator('[data-testid=chat-input]')
await visit(ap, `/chat/${g}`); await box.waitFor()
await box.fill('I am bringing my cousin, is that'); await ap.locator('[data-testid=chat-quick] button').first().click()
await until(async () => sql(`select count(*) from game_chat_messages where booking_id = '${g}'`) === '1'); await ap.waitForTimeout(700)
ok('Chat: a quick reply leaves a half-typed message alone', await box.inputValue() === 'I am bringing my cousin, is that', await box.inputValue())
await ap.locator('[data-testid=chat-mine] button').first().click(); await ap.locator('[data-testid=chat-menu-edit]').click()
ok('Chat: no quick replies while editing (they would replace the message)', await ap.locator('[data-testid=chat-quick]').count() === 0)
await ap.locator('[data-testid=chat-edit-cancel]').click()
ok('…and Cancel brings back what you were typing', await box.inputValue() === 'I am bringing my cousin, is that', await box.inputValue())
await post(ap, `/api/chat/${g}`, { text: 'Oops, wrong chat' }); const oops = sql(`select id from game_chat_messages where booking_id = '${g}' and body like 'Oops%'`)
const count = async p => (await p.evaluate(async i => (await fetch(`/api/chat/unread?ids=${i}`)).json(), g)).counts[g] ?? 0
await visit(bp, '/home'); const was = await count(bp); await post(ap, '/api/chat/message', { id: oops, action: 'delete' })
ok('Chat: a deleted message no longer counts as new', was === 2 && await count(bp) === 1, `${was} ${await count(bp)}`)
const spot = () => sql(`select count(*) from booking_splits where booking_id = '${g}' and user_id is null and status = 'pending'`)
ok('Chat: three players, one empty spot: offered a 4th', await ap.locator('[data-testid=chat-fourth]').count() === 1)
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status, invite_token) values ('${g}', '${alice.id}', null, 20, 'pending', 'fourpagestoken12345')`)
const f = await post(ap, `/api/chat/${g}`, { action: 'fourth' }, 'PATCH'); await visit(ap, `/chat/${g}`)
ok('Chat: a spot already promised by link isn’t given away on Open play as well', spot() === '1' && f.s === 400 && /invite link/.test(f.j.error) && await ap.locator('[data-testid=chat-fourth]').count() === 0, JSON.stringify(f))
const gone = game(10, '06', 'cancelled'); await visit(ap, `/chat/${gone}`)
ok('Chat: a cancelled game says so, not “a week after the game”', /cancelled/.test(await ap.innerText('[data-testid=chat-closed]')), await ap.innerText('[data-testid=chat-closed]'))
const past = game(-1, '06'); sql(`insert into game_chat_messages (booking_id, user_id, kind, body, created_at) values ('${past}', '${desk.id}', 'text', 'Any room?', now() - interval '3 days')`)
await post(ap, `/api/chat/${past}`, { text: 'Good game all' })
ok('Chat: someone who only asked a question isn’t alerted once the game has started', sql(`select count(*) from notifications where user_id = '${desk.id}' and type = 'chat:${past}'`) === '0' && sql(`select count(*) from notifications where user_id = '${ben.id}' and type = 'chat:${past}'`) === '1')

sql(`${R} delete from booking_splits where booking_id in (select id from bookings where notes = 'four-pages'); delete from game_chat_messages where booking_id in (select id from bookings where notes = 'four-pages'); delete from game_chat_state where booking_id in (select id from bookings where notes = 'four-pages'); delete from bookings where notes = 'four-pages'`)
sql(`delete from ladders where id = '${L}'; delete from tournaments where id = '${t}'; delete from notifications where type like 'ladder_challenge:%' or type like 'chat:%'`)
ok('No page errors', all.every(s => s.errors.length === 0), all.flatMap(s => s.errors).slice(0, 3).join(' | '))
await done(b)
