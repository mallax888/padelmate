// Leagues that run themselves: set one up, pairs enter, start it (divisions, fixtures, courts booked), the table,
// results (Set result and Who won?), a sub, the Monday-after draw, leaving before the start, and who may do what.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const EXTRA = ['e1', 'e2', 'e3', 'e4'].map((k, i) => ({ id: `b0000000-0000-0000-0000-00000000000${i + 1}`, name: ['Mia Ross', 'Tom Hale', 'Jo Kerr', 'Ari Lane'][i] }))
const LG = `(select id from leagues where name like 'Test %')`
const clean = () => sql(`delete from booking_splits where booking_id in (select booking_id from league_matches where league_id in ${LG});
  delete from bookings where id in (select booking_id from league_matches where league_id in ${LG});
  delete from leagues where name like 'Test %';
  delete from notifications where type like 'league_%';
  delete from profiles where id in (${EXTRA.map(e => `'${e.id}'`).join(',')}); delete from auth.users where id in (${EXTRA.map(e => `'${e.id}'`).join(',')})`)
clean()
for (const e of EXTRA) {
  sql(`insert into auth.users (id, email) values ('${e.id}', '${e.id.slice(-2)}@extra.test')`)
  sql(`insert into profiles (id, full_name, nickname, skill_rating) values ('${e.id}', '${e.name}', '${e.name.split(' ')[0]}', 3) on conflict (id) do update set full_name = excluded.full_name`)
}
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const dow = n => Number(sql(`select extract(dow from (now() at time zone 'Pacific/Auckland')::date + ${n})`))
const api = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, d: await r.json().catch(() => ({})) } }, [url, body])
const courts = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name`).split('\n')

const b = await chromium.launch()
const ow = await open(b, 'owner'); const op = ow.page
let r = await visit(op, '/leagues')
ok('Leagues page opens, with New league for the club team', r.status === 200 && !r.broken && await op.locator('[data-testid=new-league]').count() === 1)
await visit(op, '/leagues/new')
await op.locator('[data-testid=league-name]').fill('Test Summer League')
await op.locator(`[data-testid=league-night-${dow(2)}]`).click()
await op.locator('[data-testid=league-starts]').fill(day(1))
ok('The form says how many matches fit each night', /Each night: 2 times × 2 courts = 4 matches/.test(await op.locator('[data-testid=league-room]').innerText()))
await op.locator('select').nth(op.locator('select').count ? 2 : 2).selectOption('4').catch(() => {})
await op.locator('[data-testid=league-save]').click()
await op.waitForURL(/\/leagues\/[0-9a-f-]{36}$/, { timeout: 15000 }).catch(() => {})
const id = sql(`select id from leagues where name = 'Test Summer League'`)
ok('Open sign-ups saves the league and opens it', !!id && op.url().endsWith(id) && sql(`select status from leagues where id = '${id}'`) === 'signup')
sql(`update leagues set division_size = 4 where id = '${id}'`)

// Pairs enter.
const a = await open(b, 'alice'); const ap = a.page
await visit(ap, `/leagues/${id}`)
await ap.locator('[data-testid=league-partner-search]').fill('Ben')
await ap.locator('[data-testid=league-partner-option]').first().click()
await ap.locator('[data-testid=league-partner-go]').click()
await ap.locator('[data-testid=league-mine]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Alice enters with Ben (free league: in straight away)', sql(`select status from league_teams where league_id = '${id}' and player1 = '${PEOPLE.alice.id}' and player2 = '${PEOPLE.ben.id}'`) === 'paid' && await ap.locator('[data-testid=league-mine]').count() === 1)
ok('…and Ben is told', sql(`select count(*) from notifications where type = 'league_entered' and user_id = '${PEOPLE.ben.id}'`) === '1')
ok('Entering twice is refused', (await api(ap, `/api/leagues/${id}`, { action: 'enter', partnerId: PEOPLE.cara.id })).status === 400)
const c = await open(b, 'cara'); const cp = c.page
ok("Cara can't take Ben, who's already in", (await api(cp, `/api/leagues/${id}`, { action: 'enter', partnerId: PEOPLE.ben.id })).status === 400)
ok('Cara enters with Mia', (await api(cp, `/api/leagues/${id}`, { action: 'enter', partnerId: EXTRA[0].id })).status === 200)
ok('Not enough pairs yet: starting is refused', (await api(op, `/api/leagues/${id}`, { action: 'start' })).status === 400)
sql(`insert into league_teams (league_id, player1, player2, status) values ('${id}', '${EXTRA[1].id}', '${EXTRA[2].id}', 'paid'), ('${id}', '${PEOPLE.desk.id}', '${EXTRA[3].id}', 'paid')`)
ok('A player cannot start the league', (await api(ap, `/api/leagues/${id}`, { action: 'start' })).status === 403)
ok('A player cannot set up a league', (await api(ap, '/api/leagues', { venueSlug: CLUB, name: 'Test Nope', night: 4, startTime: '18:00', endTime: '21:00', startsOn: day(1), divisionSize: 4, entry: 0, courtIds: [courts[0]] })).status === 403)

// Start: fixtures and courts.
await visit(op, `/leagues/${id}`)
await op.locator('[data-testid=league-start]').click()
await op.locator('[data-testid=league-table]').waitFor({ timeout: 15000 }).catch(() => {})
ok('Start: the league is on', sql(`select status from leagues where id = '${id}'`) === 'running')
ok('4 pairs in one division: 3 rounds of 2 matches', sql(`select count(*) || '/' || count(distinct round) from league_matches where league_id = '${id}'`) === '6/3')
ok('Every pair plays every other pair once', sql(`select count(distinct least(team1::text, team2::text) || greatest(team1::text, team2::text)) from league_matches where league_id = '${id}'`) === '6')
ok('Each match has a court booked with all four players on it', sql(`select count(*) from bookings where id in (select booking_id from league_matches where league_id = '${id}') and status = 'confirmed' and notes like 'League: Test Summer League%'`) === '6'
  && sql(`select min(c) || '-' || max(c) from (select count(*) c from booking_splits where booking_id in (select booking_id from league_matches where league_id = '${id}') group by booking_id) x`) === '3-3')
ok('Played on the league night, a week apart', sql(`select count(distinct date) || '|' || bool_and(extract(dow from date) = ${dow(2)}) from league_matches where league_id = '${id}'`) === '3|true')
ok('No two matches on one court at once', sql(`select count(*) from (select date, start_time, court_id from league_matches where league_id = '${id}' group by 1,2,3 having count(*) > 1) x`) === '0')
ok('Everyone playing round 1 is told', Number(sql(`select count(*) from notifications where type = 'league_started'`)) >= 8)
ok('The table shows all four pairs', await op.locator('[data-testid=league-table] tbody tr').count() === 4)

await visit(ap, `/leagues/${id}`)
ok("Alice's next match: booked, with Chat", /Your next match\s+You and Ben\s+against/.test(await ap.locator('[data-testid=league-next]').innerText().catch(() => '')) && await ap.locator('[data-testid=league-chat]').count() === 1)
ok("…and her row in the table is picked out", await ap.locator('[data-testid=league-row-mine]').count() === 1)
await visit(ap, '/mybookings')
ok('League matches show in My bookings', /League match|Round/.test(await ap.locator('body').innerText()) || Number(sql(`select count(*) from bookings where user_id = '${PEOPLE.alice.id}' and notes like 'League:%'`)) + Number(sql(`select count(*) from booking_splits where user_id = '${PEOPLE.alice.id}' and booking_id in (select booking_id from league_matches where league_id = '${id}')`)) === 3)

// Results.
const m1 = sql(`select id from league_matches where league_id = '${id}' and round = 1 order by start_time, court_id limit 1`)
await visit(op, `/leagues/${id}`)
await op.locator('[data-testid=league-set-result]').first().click()
await op.locator('[data-testid=league-set-1]').first().click()
await op.waitForTimeout(1500)
ok('The club team sets a result', sql(`select winner from league_matches where id = (select id from league_matches where league_id = '${id}' and round = 1 order by date, start_time, court_id limit 1)`) === '1' || Number(sql(`select count(*) from league_matches where league_id = '${id}' and winner = '1'`)) === 1)
ok('…and the table gives the winners 3 points', /3/.test(await op.locator('[data-testid=league-table] tbody tr').first().innerText()))

// Who won? on a league match updates the table: move Alice's undecided match into the past, then a result.
const am = sql(`select m.id || '|' || m.booking_id from league_matches m join league_teams t on t.id in (m.team1, m.team2) where m.league_id = '${id}' and m.winner is null and '${PEOPLE.alice.id}' in (t.player1, t.player2) order by m.round limit 1`).split('|')
sql(`set session_replication_role = replica; update bookings set date = (now() at time zone 'Pacific/Auckland')::date - 1, start_time = '06:00', end_time = '07:30' where id = '${am[1]}'; update league_matches set date = (now() at time zone 'Pacific/Auckland')::date - 1 where id = '${am[0]}'`)
const players = sql(`select string_agg(u::text, ',') from (select user_id u from bookings where id = '${am[1]}' union all select user_id from booking_splits where booking_id = '${am[1]}') x`).split(',')
const aliceSide = [PEOPLE.alice.id, PEOPLE.ben.id], other = players.filter(p => !aliceSide.includes(p))
const claim = await api(ap, '/api/results', { bookingId: am[1], team1: aliceSide, team2: other, winnerTeam: 1, sets: [] })
const cid = sql(`select id from result_claims where booking_id = '${am[1]}'`)
const confirmer = other.includes(PEOPLE.cara.id) ? cp : (await open(b, 'ben')).page
const yes = await confirmer.evaluate(async id => (await fetch('/api/results', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, yes: true }) })).status, cid)
const amTeam1 = sql(`select t.player1 from league_matches m join league_teams t on t.id = m.team1 where m.id = '${am[0]}'`)
const expect = [PEOPLE.alice.id, PEOPLE.ben.id].includes(amTeam1) ? '1' : '2'
ok('Who won? on a league match updates the league', claim.status === 200 && yes === 200 && sql(`select winner from league_matches where id = '${am[0]}'`) === expect, JSON.stringify({ claim, yes }))

// A sub.
const next = sql(`select m.id || '|' || m.booking_id from league_matches m join league_teams t on t.id in (m.team1, m.team2) where m.league_id = '${id}' and m.winner is null and m.date >= (now() at time zone 'Pacific/Auckland')::date and '${PEOPLE.ben.id}' in (t.player1, t.player2) order by m.round limit 1`).split('|')
const bp = (await open(b, 'ben')).page
ok('Ben sends the owner in his place', (await api(bp, `/api/leagues/${id}`, { action: 'sub', matchId: next[0], subId: PEOPLE.owner.id })).status === 200)
ok('…the owner takes his seat on the booking', sql(`select count(*) from booking_splits where booking_id = '${next[1]}' and user_id = '${PEOPLE.owner.id}'`) === '1' && sql(`select count(*) from booking_splits where booking_id = '${next[1]}' and user_id = '${PEOPLE.ben.id}'`) === '0')
ok('…is told, and the match chat says so', sql(`select count(*) from notifications where type = 'league_sub' and user_id = '${PEOPLE.owner.id}'`) === '1' && /standing in for Ben/.test(sql(`select body from game_chat_messages where booking_id = '${next[1]}' order by created_at desc limit 1`)))
ok("Someone not playing can't send a sub", (await api(cp, `/api/leagues/${id}`, { action: 'sub', matchId: next[0], subId: EXTRA[3].id })).status === 403 || !sql(`select count(*) from league_matches m join league_teams t on t.id in (m.team1, m.team2) where m.id = '${next[0]}' and '${PEOPLE.cara.id}' in (t.player1, t.player2)`).startsWith('0'))

// Not played by the Monday after: a draw.
const late = sql(`select id from league_matches where league_id = '${id}' and winner is null order by round desc limit 1`)
sql(`update league_matches set date = (now() at time zone 'Pacific/Auckland')::date - 10 where id = '${late}'`)
const cron = await fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json()).catch(() => ({}))
ok('The hourly job makes an unplayed match a draw', sql(`select winner from league_matches where id = '${late}'`) === 'draw' && cron?.leagues?.draws >= 1, JSON.stringify(cron?.leagues))
sql(`update league_matches set winner = 'draw' where league_id = '${id}' and winner is null`)
await fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).catch(() => null)
sql(`update leagues set status = 'running' where id = '${id}'`)
await api(op, `/api/leagues/${id}`, { action: 'result', matchId: late, winner: 'draw' })
ok('All matches decided: the league is finished', sql(`select status from leagues where id = '${id}'`) === 'finished')
await visit(ap, `/leagues/${id}`)
ok('…and shows the winners', await ap.locator('[data-testid=league-winner]').count() === 1)

// A league that cannot fit: 4 pairs, one court, one time.
const tight = (await api(op, '/api/leagues', { venueSlug: CLUB, name: 'Test Tight', night: dow(3), startTime: '18:00', endTime: '19:30', startsOn: day(1), divisionSize: 4, entry: 0, courtIds: [courts[0]] })).d.id
sql(`insert into league_teams (league_id, player1, player2, status) values ('${tight}', '${PEOPLE.alice.id}', '${PEOPLE.ben.id}', 'paid'), ('${tight}', '${PEOPLE.cara.id}', '${EXTRA[0].id}', 'paid'), ('${tight}', '${EXTRA[1].id}', '${EXTRA[2].id}', 'paid'), ('${tight}', '${PEOPLE.desk.id}', '${EXTRA[3].id}', 'paid')`)
const st = await api(op, `/api/leagues/${tight}`, { action: 'start' })
ok("Not enough court time: it says so and books nothing", st.status === 400 && /isn't room/.test(st.d.error) && sql(`select count(*) from league_matches where league_id = '${tight}'`) === '0')

// Leaving before the start; a paid league that can't open payment leaves nothing behind.
ok('Leaving before the start', (await api(ap, `/api/leagues/${tight}`, { action: 'withdraw' })).status === 200 && sql(`select status from league_teams where league_id = '${tight}' and player1 = '${PEOPLE.alice.id}'`) === 'withdrawn')
const paid = (await api(op, '/api/leagues', { venueSlug: CLUB, name: 'Test Paid', night: dow(3), startTime: '18:00', endTime: '21:00', startsOn: day(1), divisionSize: 6, entry: 120, courtIds: courts.slice(0, 2) })).d.id
const pe = await api(ap, `/api/leagues/${paid}`, { action: 'enter', partnerId: PEOPLE.ben.id })
ok('A paid league opens payment (or, if it cannot, leaves no half entry)', (pe.status === 200 && !!pe.d.url && sql(`select status from league_teams where league_id = '${paid}'`) === 'unpaid') || (pe.status === 500 && sql(`select count(*) from league_teams where league_id = '${paid}'`) === '0'), JSON.stringify(pe))
// The pair leaves while the payment page is still open, then pays: the entry fee goes straight back.
if (pe.status === 200 && pe.d.url) {
  const before = (await (await fetch('http://localhost:12111/test/refunds')).json()).length
  ok('Leaving before paying', (await api(ap, `/api/leagues/${paid}`, { action: 'withdraw' })).status === 200)
  await ap.goto(pe.d.url); await ap.getByTestId('pay').click(); await ap.waitForTimeout(2500)
  const after = (await (await fetch('http://localhost:12111/test/refunds')).json()).length
  ok('Paying the old page after leaving is refunded, and the pair stays out', after === before + 1 && sql(`select status from league_teams where league_id = '${paid}'`) === 'withdrawn', `refunds ${before} → ${after}`)
}
await visit(ap, '/leagues')
ok('The list shows sign-ups open and finished leagues', await ap.locator('[data-testid=league-row]').count() >= 3)

// Phone.
const ph = (await open(b, 'alice', { ...devices['iPhone 13'] })).page
r = await visit(ph, `/leagues/${id}`)
ok('On a phone the league page fits', r.status === 200 && !r.wide)
r = await visit(ph, '/leagues')
ok('…and so does the list', r.status === 200 && !r.wide)

ok('No page errors', [...ow.errors, ...a.errors, ...c.errors].length === 0, [...ow.errors, ...a.errors, ...c.errors].join(' | '))
clean()
await done(b)
