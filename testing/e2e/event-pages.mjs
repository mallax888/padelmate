// One tournament and one league, on a phone: one header (never the tournament twice), your match with one main button,
// tabs, the finished page, the organiser's jobs at the bottom, a league's rounds, and entry fees on Money and Numbers.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`, day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`)
const clean = () => sql(`delete from tournaments where name like 'Pages Test%'; delete from leagues where name like 'Pages Test%'`)
clean()
const post = (page, url, body) => page.evaluate(async ([u, x]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [url, body])
const b = await chromium.launch(), SE = { ...devices['iPhone SE'], viewport: { width: 375, height: 667 }, screen: { width: 375, height: 667 }, colorScheme: 'dark' }
const [o, a, d] = await Promise.all([open(b, 'owner', SE), open(b, 'alice', SE), open(b, 'desk', SE)]), op = o.page, ap = a.page, dp = d.page
await Promise.all([visit(op, '/tournaments'), visit(ap, '/tournaments')])
const { alice, ben, cara, desk } = PEOPLE
const make = async (name, plus, extra = {}) => (await post(op, '/api/tournaments', { name, format: 'americano', venueSlug: CLUB, date: day(plus), courtIds: ['tak-1', 'tak-2'], pointsToWin: 24, totalRounds: 2, settings: { scoring: 'both', live: true, roundMinutes: 15 }, playerIds: [alice.id, ben.id, cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hugo Tate'], ...extra })).j.id
const tid = await make('Pages Test Live', 0); await post(op, '/api/tournaments/generate', { tournamentId: tid })
const text = (p, id) => p.locator(`[data-testid=${id}]`).innerText().catch(() => '')
const seen = (p, id) => p.locator(`[data-testid=${id}]:visible`).count()
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const times = async (p, name) => (await p.locator('main').innerText()).split(name).length - 1

// A player, while it's on
await visit(ap, `/tournaments/${tid}`)
ok('Live: the name shows once, and no "You’re in!"', await times(ap, 'Pages Test Live') === 1 && !/You.re in!/.test(await ap.innerText('main')))
ok('…the header counts every round: 0 of 4 matches, round 1 of 2', /0 of 4 matches played/.test(await text(ap, 'progress')) && /Round 1 of 2/.test(await text(ap, 'hero-round')))
ok('…your match first: You and your partner, one main button', /You.re on now\s+You and \w+\s+against \w+ and \w+/.test(await text(ap, 'your-match')) && await seen(ap, 'score-live') === 1)
ok('…all above the fold on a small phone', (await ap.locator('[data-testid=score-live]').boundingBox()).y < 600)
ok('…leaderboard first, the matches behind their tab', await seen(ap, 'leaderboard') === 1 && await seen(ap, 'to-play') === 0)
const mine = await ap.locator('[data-testid=score-live]').getAttribute('href').then(h => h.split('/').pop())
const other = sql(`select id from tournament_matches where tournament_id = '${tid}' and id <> '${mine}' limit 1`)
sql(`update tournament_matches set live_team1 = 7, live_team2 = 5 where id = '${other}'`)
await visit(ap, `/tournaments/${tid}`); await ap.click('[data-testid=hub-tab-matches]')
ok('Matches tab: the other court shows its score so far, and only mine is mine to score', /7\s+5/.test(await text(ap, 'to-play')) && await seen(ap, 'to-play') === 1 && await seen(ap, 'leaderboard') === 0 && await seen(ap, 'score-open') === 0)
await ap.click('[data-testid=hub-tab-info]')
ok('Info tab: format and courts in plain words', /Americano, 2 rounds, to 24/.test(await text(ap, 'facts')) && /Courts 1 and 2/.test(await text(ap, 'facts')))
ok('…nothing that runs it', await ap.locator('[data-testid=run-it]').count() === 0 && await fits(ap))

// The manager
await visit(dp, `/tournaments/${tid}`)
const order = await dp.evaluate(() => ['tournament-hero', 'to-play', 'hub-tabs', 'run-it'].map(t => document.querySelector(`[data-testid=${t}]`)?.getBoundingClientRect().top ?? -1))
ok('Manager: header, courts to score, tabs, and Run it last', order.every((y, i) => y >= 0 && (i === 0 || y > order[i - 1])), order.join(','))
ok('…Cancel tournament is at the bottom, not the top', (await dp.locator('[data-testid=cancel-tournament]').boundingBox()).y > order[2])
await dp.click('[data-testid=cancel-tournament]')
ok('…and asks first', /Cancel Pages Test Live\?/.test(await text(dp, 'cancel-confirm')))
await dp.click('[data-testid=sheet-cancel]')
ok('…Keep it leaves it running', sql(`select status from tournaments where id = '${tid}'`) === 'in_progress')
for (let i = 0; i < 4; i++) {
  await visit(dp, `/tournaments/${tid}`)
  await dp.locator('[data-testid=to-play] [data-testid=score-open]').first().click(); await dp.fill('[data-testid=input-1]', '14'); await dp.fill('[data-testid=input-2]', '10')
  await dp.click('[data-testid=sheet-action]'); await dp.locator('[data-testid=score-sheet]').waitFor({ state: 'detached', timeout: 8000 }); await dp.waitForTimeout(500)
}
ok('Manager scores every match from the list, and it finishes', sql(`select status from tournaments where id = '${tid}'`) === 'completed')
await visit(dp, `/tournaments/${tid}`); await dp.click('[data-testid=hub-tab-matches]')
await dp.locator('[data-testid=edit-score]').first().click()
ok('Correcting a score starts from the saved one', await dp.inputValue('[data-testid=input-1]') === '14' && await dp.inputValue('[data-testid=input-2]') === '10')
await dp.click('[data-testid=sheet-cancel]')

// When it's over
await visit(ap, `/tournaments/${tid}`)
const champ = await text(ap, 'champion')
ok('Over: who won and where you came, no "You’re in!" and no invite', /(You|\w+) won with \d+/.test(champ) && (/^You won/.test(champ) || /You came \d+(st|nd|rd|th) with \d+/.test(champ)) && !/You.re in!/.test(await ap.innerText('main')) && await ap.locator('[data-testid=signup-invite]').count() === 0, champ)
const golds = await ap.evaluate(() => (getComputedStyle(document.querySelector('[data-testid=champion]')).backgroundImage.match(/rgb\((\d+), (\d+), (\d+)\)/g) ?? []).map(c => { const [r, g, bl] = c.match(/\d+/g).map(Number); return Math.round(60 * (g - bl) / (r - bl)) }))
ok('…in a true gold, never orange (orange is only for money owed)', golds.length === 2 && golds.every(h => h >= 46), golds.join(','))

// Before it starts
const up = await make('Pages Test Social', 5, { playerIds: [ben.id], guestNames: [], startTime: '18:00', signup: { signupOpen: true, entryDollars: '0', maxPlayers: '8', refundHours: 24, waitlist: true, prizes: 'Court credit' } })
await visit(ap, `/tournaments/${up}`)
ok('Before: one header with the spots, Join, who’s in, the facts', await times(ap, 'Pages Test Social') === 1 && /1 of 8 in/.test(await text(ap, 'progress')) && /7 spots left/.test(await text(ap, 'tournament-hero')) && !/Draft|Not started/.test(await ap.innerText('main')) && /Ben/.test(await text(ap, 'who-in')))
await ap.click('[data-testid=signup-join]'); await ap.locator('[data-testid=signup-in]').waitFor({ timeout: 8000 })
ok('…joining says You’re in!, with Invite a friend', /You.re in!/.test(await text(ap, 'signup-in')) && await seen(ap, 'signup-invite') === 1 && await fits(ap))
await post(op, '/api/tournaments/entry', { tournamentId: up, action: 'cancel', reason: 'Rain' })
await visit(dp, `/tournaments/${up}`)
ok('Cancelled: it says so, and nothing can be run', /Cancelled/.test(await text(dp, 'status')) && await dp.locator('[data-testid=generate], [data-testid=run-it]').count() === 0)

// A knockout: pairs, bracket and matches behind tabs
const ko = (await post(op, '/api/tournaments', { name: 'Pages Test Cup', format: 'single_elim', venueSlug: CLUB, date: day(0), courtIds: ['tak-1'], pointsToWin: 24, totalRounds: 1, playerIds: [alice.id, ben.id], guestNames: ['Dan Kay', 'Eve West'] })).j.id
sql(`update tournament_players set pair_no = x.n, seed = x.n from (select id, (row_number() over (order by id) + 1) / 2 n from tournament_players where tournament_id = '${ko}') x where x.id = tournament_players.id`)
const drawn = await post(op, '/api/tournaments/generate', { tournamentId: ko })
await visit(dp, `/tournaments/${ko}`)
ok('Knockout: Bracket, Matches and Players tabs', drawn.s === 200 && (await dp.locator('[data-testid^=hub-tab-]').allInnerTexts()).join() === 'Bracket,Matches,Players' && await seen(dp, 'bracket') === 1, JSON.stringify(drawn.j))
await dp.locator('[data-testid=score-open]').first().click(); await dp.fill('[data-testid=input-1]', '6'); await dp.fill('[data-testid=input-2]', '6'); await dp.click('[data-testid=sheet-action]')
ok('…a draw is caught: a knockout needs a winner', /needs a winner/.test(await text(dp, 'score-sheet')))

// A league
const courts = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name`).split('\n')
const lg = sql(`insert into leagues (venue_slug, name, night, start_time, end_time, starts_on, entry_cents, status, division_size, court_ids) values ('${CLUB}', 'Pages Test League', ${sql(`select extract(dow from ${T} + 2)`)}, '18:00', '21:00', ${T} + 1, 12000, 'signup', 4, array['${courts[2]}','${courts[3]}']::uuid[]) returning id`)
const before = await (async () => { await visit(op, '/admin/money'); return /tournament entries/.test(await op.innerText('main')) })()
await visit(ap, `/leagues/${lg}`)
ok('League, before: one header with the night and pairs in', /Sign-ups open/.test(await text(ap, 'league-hero')) && /0 pairs in/.test(await text(ap, 'league-hero')) && await times(ap, 'Pages Test League') === 1)
await ap.locator('[data-testid=league-partner-go]').click({ force: true })
ok('…Enter without a partner says what’s missing', /partner first/i.test(await ap.locator('body').innerText()))
const extra = [1, 2, 3, 4].map(n => { const id = `d0000000-0000-0000-0000-0000000000e${n}`; sql(`set session_replication_role = replica; insert into auth.users (id, email) values ('${id}', 'e${n}@ep.test') on conflict do nothing; insert into profiles (id, full_name, role, home_venue_slug) values ('${id}', 'Extra${n} Player', 'member', '${CLUB}') on conflict (id) do nothing`); return id })
for (const [x, y] of [[alice.id, ben.id], [cara.id, extra[0]], [extra[1], extra[2]], [desk.id, extra[3]]]) sql(`insert into league_teams (league_id, player1, player2, status) values ('${lg}', '${x}', '${y}', 'paid')`)
await visit(op, '/admin/money?p=month')
const line = await text(op, 'money-entries')
ok('Money: a line for league and tournament entries (4 pairs at $120)', !before && /\+ \$480(\.00)? league and tournament entries \(4\)/.test(line), line)
await visit(op, '/admin/numbers')
ok('…the same $480 Numbers counts', /\$480/.test(await op.innerText('main')))
await visit(dp, '/admin/money').catch(() => {})
ok('…and a manager sees the same', /\$480/.test(await text(dp, 'money-entries')), await text(dp, 'money-entries'))
const st = await post(op, `/api/leagues/${lg}`, { action: 'start' })
await visit(ap, `/leagues/${lg}`)
ok('League on: your match, then the table, then one round at a time', st.s === 200 && await ap.locator('[data-testid=league-match]').count() === 2 && await ap.evaluate(() => { const y = t => document.querySelector(`[data-testid=${t}]`).getBoundingClientRect().top; return y('league-next') < y('league-table') && y('league-table') < y('league-round') }), JSON.stringify(st.j))
const r1 = await text(ap, 'league-round'); await ap.click('[data-testid=league-round-2]'); const r2 = await text(ap, 'league-round')
ok('…tapping Round 2 shows round 2', r1 !== r2 && await ap.locator('[data-testid=league-round-2][aria-selected=true]').count() === 1 && await fits(ap))
await ap.click('[data-testid=league-cant]')
ok('…Can’t make it? opens in a pop-up', /Send someone in your place/.test(await text(ap, 'league-sub-sheet')))
await visit(dp, `/leagues/${lg}`)
ok('Manager: the matches come before the table', await dp.evaluate(() => { const y = t => document.querySelector(`[data-testid=${t}]`).getBoundingClientRect().top; return y('league-round') < y('league-table') }))

// The shared results and the invite
const g = await b.newContext(SE), gp = await g.newPage(); await visit(gp, `/t/${tid}`)
const shared = await gp.locator('main').innerText()
ok('Shared results: numbered medals, no emoji', await gp.locator('[data-testid=shared-podium] [data-medal]').count() === 2 && !/[\u{1F947}-\u{1F949}]/u.test(shared) && await fits(gp))
const lines = await gp.locator('[data-testid=points-line]').evaluateAll(e => e.map(x => getComputedStyle(x).backgroundColor))
ok('…each line of points in its medal’s colour, blue from fourth down', lines[0] === 'rgb(245, 208, 51)' && lines[1] === 'rgb(207, 214, 222)' && lines[2] === 'rgb(217, 144, 90)' && lines.length === 8 && new Set(lines.slice(3)).size === 1 && !lines.slice(0, 3).includes(lines[3]), lines.join(' '))
const badge = await gp.locator('[data-testid=shared-badge]').evaluate(e => ({ t: e.innerText.trim(), px: parseFloat(getComputedStyle(e).fontSize) }))
ok('…Champion in big letters, said once', badge.t === 'Champion' && badge.px >= 20 && shared.split(/champion/i).length === 2, JSON.stringify(badge))
ok('No page errors', [o, a, d].every(x => x.errors.length === 0), [o, a, d].flatMap(x => x.errors).join(' | '))
sql(`set session_replication_role = replica; delete from booking_splits where booking_id in (select booking_id from league_matches where league_id = '${lg}'); delete from bookings where id in (select booking_id from league_matches where league_id = '${lg}'); delete from profiles where id in (${extra.map(x => `'${x}'`).join(',')}); delete from auth.users where id in (${extra.map(x => `'${x}'`).join(',')})`)
clean()
await done(b)
