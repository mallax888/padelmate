// Record match, as "Who won?": the last game is there with everyone from the booking on the court, whoever booked it or
// joined it; tap the side that won. Other games without a score are listed; one that wasn't booked here is added by hand.
// Nothing counts until another player says yes, by hand or not.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const psql = a => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', ...a]).toString().trim(), sql = q => psql(['-c', q])
const { alice, ben, cara } = PEOPLE, C = 'auckland-takapuna', N = 'who-won-page', R = 'set session_replication_role = replica;', Q = t => `[data-testid=${t}]`, DANA = 'a0000000-0000-0000-0000-0000000000f7'
const all = [alice.id, ben.id, cara.id, DANA].map(i => `'${i}'`).join(','), idIn = o => o.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const wipe = () => sql(`${R} delete from result_claims where claimed_by in (${all}); delete from result_skips where user_id in (${all}); delete from matches where recorded_by in (${all}) and created_at > now() - interval '1 hour';
  delete from open_match_players where match_id in (select id from open_matches where notes = '${N}'); delete from open_matches where notes = '${N}'; delete from booking_splits where booking_id in (select id from bookings where notes = '${N}'); delete from bookings where notes = '${N}'; delete from notifications where type like 'result_%'`)
wipe(); sql(`delete from profiles where id = '${DANA}'; delete from auth.users where id = '${DANA}'`)
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('${DANA}', 'dana@test.nz', 'pw12345678', '{"full_name":"Dana Fourth"}')`); sql(`update profiles set full_name = 'Dana Fourth', onboarding_completed = true where id = '${DANA}'`)
// Everything they've already played is put aside, so only this test's games are listed.
const aside = sql(`select string_agg(id::text, ',') from bookings where user_id in (${all}) and status = 'confirmed' and date <= current_date + 1`), list = aside.split(',').filter(Boolean).map(i => `'${i}'`).join(',') || 'null'
sql(`${R} update bookings set status = 'cancelled' where id in (${list})`)
const court = sql(`select id from courts where venue_slug = '${C}' and name = 'Court 2' limit 1`)
// A game that ended some hours ago, by the club's clock.
const played = (who, hoursAgo, others = []) => {
  const id = idIn(sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes)
    select '${who}', '${court}', s::date, s::time, least(s + interval '20 minutes', s::date + interval '23 hours 59 minutes')::time, 60, 'confirmed', 80, 'card', 'pi_x', '${N}' from (select date_trunc('minute', (now() at time zone 'Pacific/Auckland') - interval '${hoursAgo} hours') - interval '21 minutes' as s) t returning id`))
  for (const u of others) sql(`${R} insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${who}', '${u}', 20, 'paid')`)
  return id
}
const claim = id => sql(`select status || '|' || winner_team || '|' || sets::text from result_claims where booking_id = '${id}' order by created_at desc limit 1`)
const pts = id => Number(sql(`select ranking_points from profiles where id = '${id}'`)), matches = () => Number(sql(`select count(*) from matches where recorded_by in (${all}) and created_at > now() - interval '1 hour'`))
const call = (p, m, u, x) => p.evaluate(async ([m, u, x]) => { const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [m, u, x])
const says = async (p, re) => p.locator('[role=status]').filter({ hasText: re }).first().waitFor({ timeout: 5000 }).then(() => true, () => false)
const pic = async (p, n) => { if (process.env.PICS) { await p.waitForTimeout(600); console.log(`PIC|${n}.png|` + (await p.screenshot({ fullPage: true })).toString('base64')) } }
const b = await chromium.launch()
try {
  const g1 = played(alice.id, 0, [ben.id, cara.id]), g2 = played(ben.id, 24 * 4, [alice.id]), g3 = played(alice.id, 24 * 6)
  const om = idIn(sql(`${R} insert into open_matches (organizer_id, booking_id, court_id, venue_slug, date, start_time, end_time, match_type, skill_min, skill_max, spots_total, visibility, status, notes) select '${alice.id}', id, court_id, '${C}', date, start_time, end_time, 'casual', 1, 7, 4, 'public', 'full', '${N}' from bookings where id = '${g1}' returning id`))
  sql(`${R} insert into open_match_players (match_id, player_id, status) values ('${om}', '${DANA}', 'accepted')`)
  const soon = idIn(sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${alice.id}', '${court}', current_date + 3, '10:00', '11:00', 60, 'confirmed', 80, 'card', '${N}') returning id`))
  const a = await open(b, 'alice', { ...devices['iPhone SE'], viewport: { width: 375, height: 667 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }), p = a.page, bn = await open(b, 'ben', { viewport: { width: 1280, height: 900 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }), bp = bn.page
  await visit(p, '/record-match'); await p.locator(Q('result-card')).waitFor()
  const card = await p.locator(Q('result-card')).innerText()
  ok('The last game is there as soon as it ends, with everyone from the booking', await p.locator(Q('result-card')).getAttribute('data-booking') === g1 && ['You', 'Ben', 'Cara', 'Dana'].every(n => card.includes(n)), card.replace(/\n/g, ' '))
  ok('…two a side, me on the left, and nobody to pick', await p.locator(Q('result-side-1')).innerText().then(t => /You[\s\S]*We won/.test(t)) && /They won/.test(await p.locator(Q('result-side-2')).innerText()) && await p.locator('[data-testid^=seat-]').count() === 0)
  const others = await p.locator(Q('other-game')).allInnerTexts()
  ok('Other games without a score: who with, or the court when nobody was named', others.length === 2 && /With Ben/.test(others[0]) && /Court 2, Takapuna/.test(others[1]) && others.every(t => /Add score/.test(t)), others.join(' | ').replace(/\n/g, ' '))
  ok('…a game still to come isn’t there', !(await p.locator('main').innerHTML()).includes(soon))
  ok('Phone: nothing runs off the side', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('[data-testid^=result-side] span')].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).textOverflow === 'ellipsis' || getComputedStyle(e).display === 'inline')))
  await p.click(Q('result-save')); ok('Save before picking a side says why', await says(p, /Tap the side that won/))
  const left = await p.locator(Q('result-side-1')).innerText(); await p.click(Q('result-teams')); ok('Change teams pairs me with someone else', await p.locator(Q('result-side-1')).innerText() !== left && /You/.test(await p.locator(Q('result-side-1')).innerText()))
  await p.click(Q('result-teams')); await p.click(Q('result-teams'))
  await p.click(Q('result-side-1')); await p.fill(Q('result-set-0-t1'), '6'); await p.fill(Q('result-set-0-t2'), '4'); await p.fill(Q('result-set-1-t1'), '6')
  await p.click(Q('result-save')); ok('A half-filled set is asked about, not taken as 6-0', await says(p, /Fill in both scores for set 2/) && claim(g1) === '')
  await p.fill(Q('result-set-1-t2'), '3'); await pic(p, 'won-phone'); await p.evaluate(() => scrollTo(0, 0))
  const before = [alice.id, ben.id, cara.id, DANA].map(pts), m0 = matches()
  await p.click(Q('result-save')); ok('Saved: it says it counts once another player says yes', await says(p, /counts once another player says yes/))
  ok('…it waits, with the score, and no points yet', claim(g1) === 'waiting|1|[{"t1": 6, "t2": 4}, {"t1": 6, "t2": 3}]' && matches() === m0 && pts(alice.id) === before[0], claim(g1))
  await p.waitForFunction(id => document.querySelector('[data-testid=result-card]')?.dataset.booking !== id, g1, { timeout: 8000 }).catch(() => {})
  ok('…and the next game without a score comes up', await p.locator(Q('result-card')).getAttribute('data-booking') === g2 && /I won/.test(await p.locator(Q('result-side-1')).innerText()) && await p.locator(Q('result-teams')).count() === 0)
  ok('…the other three are asked, whoever they came through', sql(`select count(distinct user_id) from notifications where type = 'result_confirm' and user_id in ('${ben.id}', '${cara.id}', '${DANA}')`) === '3')
  const c1 = sql(`select id from result_claims where booking_id = '${g1}'`), yes = await call(bp, 'PATCH', '/api/results', { id: c1, yes: true })
  ok('Ben says yes: it counts once, for the right two', yes.s === 200 && matches() === m0 + 1 && pts(alice.id) > before[0] && sql(`select count(*) from matches where booking_id = '${g1}'`) === '1', JSON.stringify(yes))
  await visit(p, `/record-match?bookingId=${g1}`); ok('Opening that booking again says it already has a result', /already has a result/.test(await p.locator(Q('result-note')).innerText()))

  // Ben's own list, on a computer: opened from one booking, that one is first.
  const g4 = played(ben.id, 48, [cara.id])
  await visit(bp, `/record-match?bookingId=${g2}`); await bp.locator(Q('result-card')).waitFor(); await pic(bp, 'won-computer')
  ok('Computer: the booking it was opened from is first, the rest beside it', await bp.locator(Q('result-card')).getAttribute('data-booking') === g2 && await bp.locator(Q('other-game')).count() === 1 && await bp.evaluate(() => document.querySelector('[data-testid=other-games]').getBoundingClientRect().left > document.querySelector('[data-testid=result-card]').getBoundingClientRect().right))
  await bp.click(Q('other-game')); ok('…tapping another puts it on the court', await bp.locator(Q('result-card')).getAttribute('data-booking') === g4)
  const nosy = await call(p, 'POST', '/api/results', { bookingId: g4, team1: [alice.id], team2: [ben.id], winnerTeam: 1, sets: [] }); ok('Someone who wasn’t in a game can’t send its result', nosy.s === 409 && claim(g4) === '', String(nosy.s))

  // A booking that never said who was playing: pick them, and it's marked as sorted.
  await visit(p, '/record-match'); await p.locator(Q('other-game')).last().click(); await p.locator(Q('booking-banner')).waitFor()
  ok('A game with nobody named asks who played, from the booking', new URL(p.url()).searchParams.get('bookingId') === g3 && await p.locator(Q('seat-0')).getAttribute('data-player') === alice.id)
  const hand = x => ({ team1p1: alice.id, team2p1: ben.id, sets: [{ t1: 6, t2: 2 }, { t1: 6, t2: 1 }], matchWinner: 1, ...x })
  const r3 = await call(p, 'POST', '/api/record-match', hand({ bookingId: g3, idempotencyKey: 'wwp-3' })); ok('…it waits for a yes too, against that booking', r3.s === 200 && r3.j.waiting === true && claim(g3).startsWith('waiting|1'), JSON.stringify(r3))
  await visit(p, '/record-match'); ok('…and leaves the list', !(await p.locator('main').innerHTML()).includes(g3))

  // Played somewhere else, added by hand.
  ok('There’s a way to add a game that wasn’t booked here', await p.locator(Q('result-by-hand')).getAttribute('href') === '/record-match?hand=1')
  const m1 = matches(), p1 = pts(alice.id), twice = await Promise.all([1, 2].map(() => call(p, 'POST', '/api/record-match', hand({ idempotencyKey: 'wwp-5', notes: 'At the beach' }))))
  ok('By hand: sent once however many taps, nothing counts yet', twice.every(r => r.s === 200) && sql(`select count(*) from result_claims where client_key = 'wwp-5'`) === '1' && matches() === m1 && pts(alice.id) === p1, JSON.stringify(twice))
  const c5 = sql(`select id from result_claims where client_key = 'wwp-5'`), own = await call(p, 'PATCH', '/api/results', { id: c5, yes: true }); ok('…the one who sent it can’t say yes to it', own.s === 404)
  sql(`update result_claims set status = 'rejected' where claimed_by = '${alice.id}' and id <> '${c5}' and status = 'waiting'`)
  await visit(bp, '/home'); const pop = bp.locator(Q('confirm-result')); await pop.waitFor(); const pt = await pop.innerText()
  ok('…Ben’s pop-up says who beat whom', /Alice beat You/i.test(pt) && /6-2 6-1/.test(pt) && /a game you played/.test(pt), pt.replace(/\n/g, ' '))
  await bp.click(Q('confirm-result-yes')); await bp.waitForTimeout(1500)
  ok('…his yes counts it, note and all', matches() === m1 + 1 && pts(alice.id) > p1 && sql(`select notes from matches where recorded_by = '${alice.id}' order by created_at desc limit 1`) === 'At the beach')
  const fake = await call(p, 'POST', '/api/record-match', hand({ team2p1: '00000000-0000-0000-0000-00000000dead', idempotencyKey: 'wwp-6' })), notMine = await call(p, 'POST', '/api/record-match', { ...hand({ idempotencyKey: 'wwp-7' }), team1p1: cara.id }), wrong = await call(p, 'POST', '/api/record-match', hand({ matchWinner: 2, idempotencyKey: 'wwp-8' }))
  ok('Someone who isn’t a player, a game I wasn’t in, and a score for the other side are refused', fake.s === 400 && notMine.s === 403 && wrong.s === 400, [fake.s, notMine.s, wrong.s].join())
  ok('Signed out: refused', (await fetch(`${BASE}/api/record-match`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status === 401)

  // Before the 087 database change: by hand counts straight away, as it always has.
  sql(`delete from result_claims where booking_id is null; drop index if exists result_claims_client_key; alter table result_claims drop column notes, drop column client_key, alter column booking_id set not null; notify pgrst, 'reload schema'`); await p.waitForTimeout(1500)
  const m2 = matches(), old = await call(p, 'POST', '/api/record-match', hand({ idempotencyKey: 'wwp-9' })); ok('Before the database change is run, adding by hand still works', old.s === 200 && !old.j.waiting && matches() === m2 + 1, JSON.stringify(old))
  psql(['-f', 'supabase/migrations/087_results_by_hand.sql']); psql(['-f', 'supabase/migrations/087_results_by_hand.sql']); await p.waitForTimeout(1500)
  const now = await call(p, 'POST', '/api/record-match', hand({ idempotencyKey: 'wwp-10' })); ok('…and after it (run twice, no harm), it waits for a yes', now.s === 200 && now.j.waiting === true && matches() === m2 + 1, JSON.stringify(now))
  sql(`${R} delete from bookings where notes = '${N}'`); await visit(p, '/record-match'); ok('Nothing left to score: it says so', /No games waiting for a score/.test(await p.locator(Q('no-results-needed')).innerText()))
  ok('No page errors', a.errors.length + bn.errors.length === 0, [...a.errors, ...bn.errors].join(' | '))
} finally { wipe(); sql(`${R} update bookings set status = 'confirmed' where id in (${list}); delete from profiles where id = '${DANA}'; delete from auth.users where id = '${DANA}'`) }
await done(b)
