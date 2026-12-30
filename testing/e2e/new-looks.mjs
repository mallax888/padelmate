// The five player areas in the new look: Compete (Tournaments, Leagues, Ladders on one switch), My bookings with the
// month, Play's header and game cards, Record match on the court, and the profile card. What each one does, not just
// that it opens. PICS=1 prints a picture of each page as well.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const R = 'set session_replication_role = replica;', CLUB = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`
const { alice, ben, cara } = PEOPLE
const X = [['c1', 'Mia Ross', 3.2], ['c2', 'Tom Hale', 3.6], ['c3', 'Jo Kerr', 2.8], ['c4', 'Ari Lane', 4]].map(([k, name, r]) => ({ id: `d0000000-0000-0000-0000-0000000000${k}`, name, r }))
const ids = X.map(x => `'${x.id}'`).join(',')
const clean = () => sql(`${R} delete from matches where team1_player1_id = '${alice.id}' and created_at > now() - interval '1 hour';
  delete from open_match_players where match_id in (select id from open_matches where notes like 'nl-test%'); delete from open_matches where notes like 'nl-test%';
  delete from booking_splits where booking_id in (select id from bookings where notes = 'nl-test'); delete from bookings where notes = 'nl-test';
  delete from tournament_players where tournament_id in (select id from tournaments where name like 'NL %'); delete from tournaments where name like 'NL %';
  delete from league_teams where league_id in (select id from leagues where name like 'NL %'); delete from leagues where name like 'NL %';
  delete from ladder_entries where ladder_id in (select id from ladders where name like 'NL %'); delete from ladders where name like 'NL %';
  delete from profiles where id in (${ids}); delete from auth.users where id in (${ids})`)
clean()
const was = sql(`select coalesce(nickname, '') || '|' || skill_rating || '|' || coalesce(skill_level, '') || '|' || wins || '|' || losses || '|' || ranking_points from profiles where id = '${alice.id}'`).split('|')
const day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`)
for (const x of X) sql(`${R} insert into auth.users (id, email) values ('${x.id}', '${x.id.slice(-2)}@nl.test'); insert into profiles (id, full_name, skill_rating, role, home_venue_slug) values ('${x.id}', '${x.name}', ${x.r}, 'member', '${CLUB}') on conflict (id) do update set full_name = excluded.full_name, skill_rating = excluded.skill_rating, role = 'member'`)
const courts = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name`).split('\n')
const book = (who, plus, from, to, court = 0) => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id) values ('${who}', '${courts[court]}', ${T} + ${plus}, '${from}', '${to}', 90, 'confirmed', 64, 'card', 'nl-test', 'pi_nl') returning id`)
const split = (bk, who) => sql(`${R} insert into booking_splits (booking_id, user_id, invited_by, amount_nzd, status) values ('${bk}', '${who}', '${alice.id}', 16, 'paid')`)
const tour = (name, plus, max, who, cents) => { const id = sql(`insert into tournaments (name, format, venue_slug, date, start_time, status, signup_open, max_players, entry_cents) values ('${name}', 'americano', '${CLUB}', '${day(plus)}', '09:00', 'draft', true, ${max}, ${cents}) returning id`); for (const w of who) sql(`${R} insert into tournament_players (tournament_id, player_id) values ('${id}', '${w}')`) }
const league = (name, plus, status) => { const l = sql(`insert into leagues (venue_slug, name, night, start_time, end_time, starts_on, entry_cents, status) values ('${CLUB}', '${name}', 3, '18:00', '21:00', ${T} + ${plus}, 12000, '${status}') returning id`); sql(`insert into league_teams (league_id, player1, player2, status) values ('${l}', '${X[0].id}', '${X[1].id}', 'paid'), ('${l}', '${X[2].id}', '${X[3].id}', 'paid')`) }
const game = (plus, from, to, who, min, max, court) => {
  const bk = book(who[0], plus, from, to, court)
  const m = sql(`${R} insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, status, notes) values ('${bk}', '${who[0]}', '${CLUB}', '${courts[court]}', ${T} + ${plus}, '${from}', '${to}', 'public', 'casual', ${min}, ${max}, 4, 'open', 'nl-test ${from}') returning id`)
  for (const w of who) sql(`${R} insert into open_match_players (match_id, player_id, status) values ('${m}', '${w}', 'accepted')`)
  return m
}

const shot = async (p, name, full = true) => { if (process.env.PICS) console.log(`PIC|${name}|${(await p.screenshot({ fullPage: full, type: 'jpeg', quality: 82 })).toString('base64')}`) }
const text = l => l.innerText({ timeout: 5000 }).catch(() => ''), errs = []
const b = await chromium.launch()
const look = process.env.DARK ? { colorScheme: 'dark' } : {}
let pc, ph
// The same page on a computer and on a small phone.
const both = (path, name, act = async () => {}) => Promise.all([[pc, 'pc'], [ph, 'ph']].map(async ([p, k]) => {
  const v = await visit(p.page, path); await p.page.waitForTimeout(500)
  ok(`${path.slice(0, 9)} on a ${k === 'pc' ? 'computer' : 'phone'}: opens, nothing runs off the side`, v.status === 200 && !v.broken && !v.wide)
  await shot(p.page, `${name}-${k}`); await act(p.page, k)
}))
try {
  tour('NL Summer Americano', 9, 16, [ben.id, cara.id, ...X.map(x => x.id)], 2500); tour('NL Friday Knockout', 15, 8, [ben.id, cara.id], 3000); tour('NL Full House', 20, 2, [ben.id, cara.id], 0)
  league('NL Wednesday League', 12, 'signup'); league('NL Winter League', -60, 'finished')
  const lad = sql(`insert into ladders (name, venue_slug, max_challenge_gap) values ('NL Club Ladder', '${CLUB}', 3) returning id`)
  ;[X[1].id, X[3].id, ben.id, alice.id, cara.id].forEach((p, i) => sql(`${R} insert into ladder_entries (ladder_id, player_id, position) values ('${lad}', '${p}', ${i + 1})`))
  const soonDay = day(3), g1 = book(alice.id, 3, '06:00', '07:30'), past = book(alice.id, -4, '06:00', '07:30'), past2 = book(alice.id, -6, '06:00', '07:30')
  split(g1, ben.id); for (const w of [X[0].id, X[1].id, X[2].id]) split(past, w)
  split(past2, X[0].id)
  sql(`${R} update profiles set skill_rating = 3.4, nickname = null, skill_level = 'intermediate', wins = 0, losses = 0 where id = '${alice.id}'`)
  const near = game(4, '05:00', '06:30', [X[0].id, X[1].id, X[2].id], 2.5, 4, 1); game(5, '05:30', '07:00', [cara.id, X[3].id], 5, 7, 1)
  ;[pc, ph] = await Promise.all([open(b, 'alice', { ...look, viewport: { width: 1280, height: 860 } }), open(b, 'alice', { ...devices['iPhone SE'], ...look, viewport: { width: 375, height: 667 }, screen: { width: 375, height: 667 } })]); errs.push(pc.errors, ph.errors)

  // 1 · Compete
  await both('/tournaments', 'compete', async (p, k) => {
    const cards = p.locator('[data-testid=signup-card]'), big = await text(cards.filter({ hasText: 'NL Summer' }))
    ok(`Compete (${k}): one switch, Tournaments picked`, await p.locator('[data-testid=compete-tabs] a').count() === 3 && await text(p.locator('[data-testid=compete-tabs] [aria-current=page]')) === 'Tournaments')
    ok('…the soonest is the big card: 6 of 16 in, 10 spots left, Join · $25', (k === 'pc' ? /6 of 16 in · 10 spots left/ : /10 spots left/).test(big) && /Join · \$25/.test(big), big)
    ok('…the others say how many spots are left and the price', /6 spots left[\s\S]*\$30/.test(await text(cards.filter({ hasText: 'NL Friday' }))) && /Full[\s\S]*Free/.test(await text(cards.filter({ hasText: 'NL Full' }))))
    await p.locator('[data-testid=compete-tabs] a', { hasText: 'Leagues' }).click()
    ok('…the switch goes to Leagues', await p.waitForURL(u => u.pathname === '/leagues', { timeout: 10000 }).then(() => true, () => false))
  })
  await both('/leagues', 'leagues', async (p, k) => { const t = await text(p.locator('[data-testid=league-row]').filter({ hasText: 'NL Wednesday' })); ok(`Leagues (${k}): the one taking pairs is the big card, with the price`, /Sign-ups open/i.test(t) && /Enter · \$120/.test(t), t) })
  await both('/ladders', 'ladders', async (p, k) => { const t = await text(p.locator('[data-testid=ladder-list-row]').filter({ hasText: 'NL Club' })); ok(`Ladders (${k}): my own spot on it`, /#4/.test(t) && /5 players/.test(t), t) })

  // 2 · My bookings and the month
  await both('/mybookings', 'mine', async (p, k) => {
    const cal = p.locator('[data-testid=month-of-games]'), at = () => cal.getAttribute('data-month'), M = soonDay.slice(0, 7)
    for (let i = 0; i < 12 && (await at()) !== M; i++) await cal.locator((await at()) < M ? '[aria-label="Month after"]' : '[aria-label="Month before"]').click()
    const real = sql(`select string_agg(distinct to_char(d, 'YYYY-MM-DD'), ',' order by to_char(d, 'YYYY-MM-DD')) from (select date d from bookings where user_id = '${alice.id}' and status <> 'cancelled' union select b.date from booking_splits s join bookings b on b.id = s.booking_id where s.user_id = '${alice.id}' and s.status = 'paid') x where to_char(d, 'YYYY-MM') = '${M}'`)
    const blue = (await cal.locator('[data-testid=game-day]').evaluateAll(l => l.map(x => x.dataset.date))).join(',')
    ok(`My bookings (${k}): the blue days are exactly the days with a game`, blue === real, `${blue} vs ${real}`)
    await cal.locator(`[data-date="${soonDay}"]`).click(); await p.waitForTimeout(700)
    ok('…tapping one shows that game, lit up', await p.locator('[id^="booking-"].lit-game').first().isVisible().catch(() => false))
    ok('…how many are coming up is said once', ((await text(p.locator('main'))).match(/coming up/gi) ?? []).length === 1)
  })
  {
    const cal = pc.page.locator('[data-testid=month-of-games]'), pd = day(-4)
    for (let i = 0; i < 3 && (await cal.getAttribute('data-month')) > pd.slice(0, 7); i++) await cal.locator('[aria-label="Month before"]').click()
    await cal.locator(`[data-date="${pd}"]`).click(); await pc.page.waitForTimeout(300)
    ok('…a day already played opens Past', /^Past/.test(await text(pc.page.locator('[data-testid=mine-tabs] [aria-pressed=true]'))))
  }

  // 3 · Play
  await both('/find-a-game', 'play', async (p, k) => {
    const cards = p.locator('[data-testid=open-game]'), mine = cards.filter({ hasText: 'nl-test 05:00' }), t = await text(mine.first())
    ok(`Play (${k}): one button up top, Start a game`, await p.locator('[data-testid=play-hero] a:visible').count() === 1 && await p.locator('a[href="/book?open=1"]:visible').count() === 1)
    ok('…a card says when, where, the level and the spots left', /5:00 am[\s\S]*Takapuna · Level 2\.5–4 · 90 min[\s\S]*1 spot left[\s\S]*Fits you/.test(t), t)
    if (k === 'ph') { const y = (await cards.first().boundingBox())?.y ?? 999; ok('…and on a small phone the first game shows without scrolling', y < 460, String(y)) }
    const n = await cards.count(), fits = p.locator('[data-testid=open-play-filters] button', { hasText: 'Fits my level' })
    await fits.click(); ok('…Fits my level hides the harder one', await cards.count() < n && await mine.count() === 1); await fits.click()
  })
  await pc.page.locator('[data-testid=open-game]').filter({ hasText: 'nl-test 05:00' }).locator('[data-testid=join]').click(); await pc.page.waitForTimeout(1500)
  ok('…Join asks the organiser', sql(`select status from open_match_players where match_id = '${near}' and player_id = '${alice.id}'`) === 'pending')

  // 4 · Record match
  await both('/record-match?hand=1', 'record', async (p, k) => {
    ok(`Adding a game by hand (${k}): I'm already on, and the people I play with are there to tap`, await p.locator('[data-testid=seat-0]').getAttribute('data-player') === alice.id && await p.locator(`[data-testid=pick-face][data-player="${X[0].id}"]`).count() === 1)
    if (k === 'ph') { const y = await p.locator('[data-testid=flow-continue]').boundingBox(), bar = await p.locator('[data-testid=tab-bar]').boundingBox(); ok('…on a small phone Next is on screen without scrolling', y.y + y.height <= bar.y, `button ends ${Math.round(y.y + y.height)}, bar starts ${Math.round(bar.y)}`) }
  })
  {
    const p = ph.page, tap = id => p.locator(`[data-testid=pick-face][data-player="${id}"]`).click(), at = i => p.locator(`[data-testid=seat-${i}]`).getAttribute('data-player')
    await p.locator('[data-testid=flow-continue]').click({ force: true }); await p.waitForTimeout(300)
    ok('…Next too early says why', /Pick a player for each side first/.test((await p.locator('[role=status]').allInnerTexts()).join()))
    await tap(X[0].id); await tap(X[1].id); await tap(X[2].id)
    ok('…three taps fill the court', await at(1) === X[0].id && await at(2) === X[1].id && await at(3) === X[2].id)
    await shot(p, 'record-full-ph')
    await p.locator('[data-testid=seat-3]').click(); ok('…tapping someone takes them off', await at(3) === null)
    await p.locator('[data-testid=find-player]').click(); await p.fill('[data-testid=player-search]', 'ari'); await p.locator('[data-testid=found-player]').first().click()
    ok('…and a search puts someone else on', await at(3) === X[3].id)
    await p.locator('[data-testid=flow-continue]').click()
    for (const n of [1, 2]) {
      for (let i = 0; i < 6; i++) await p.locator('[aria-label="Team 1 plus one"]').click()
      for (let i = 0; i < 3; i++) await p.locator('[aria-label="Team 2 plus one"]').click()
      if (n === 1) await shot(p, 'record-score-ph')
      await p.locator('[data-testid=confirm-set]').click(); await p.waitForTimeout(200)
    }
    await p.locator('[data-testid=record-match]').click(); await p.waitForURL(u => u.pathname === '/record-match' && !u.search, { timeout: 15000 }).catch(() => {})
    const m = sql(`select array_to_string(team1, ',') || ',' || array_to_string(team2, ',') || ',' || winner_team || ',' || status || ',' || (booking_id is null) from result_claims where claimed_by = '${alice.id}' order by created_at desc limit 1`)
    ok('…it goes to the others with the right four people and winner, and waits for a yes', m === [alice.id, X[0].id, X[1].id, X[3].id, 1, 'waiting', true].join(','), m)
    ok('…so no match and no points yet', sql(`select count(*) from matches where team1_player1_id = '${alice.id}' and created_at > now() - interval '2 minutes'`) === '0')
    sql(`delete from result_claims where claimed_by = '${alice.id}' and booking_id is null; delete from notifications where type = 'result_confirm'`)
    // (as if one of them had said yes)
    sql(`insert into matches (player1_id, player2_id, winner_id, team1_player1_id, team1_player2_id, team2_player1_id, team2_player2_id, team1_sets, team2_sets, winner_team, score, recorded_by, played_at) values ('${alice.id}', '${X[1].id}', '${alice.id}', '${alice.id}', '${X[0].id}', '${X[1].id}', '${X[3].id}', 2, 0, 1, '6-3 6-3', '${alice.id}', now())`)
    sql(`set session_replication_role = replica; update profiles set wins = 1 where id = '${alice.id}'`)
  }
  {
    const p = pc.page; await visit(p, '/record-match?hand=1'); await p.locator('[data-testid=format] [role=radio]').nth(1).click()
    ok('Singles: one spot a side', await p.locator('[data-testid^=seat-]').count() === 2)
    ok("…and it says why it can't go on yet", /at least one player on each side/.test(await text(p.locator('[data-testid=who-hint]'))))
  }

  // 5 · Profile
  await both(`/players/${alice.id}`, 'profile', async (p, k) => {
    const t = await text(p.locator('[data-testid=player-stats]')); ok(`Profile (${k}): level, points, wins and % won up top`, /level[\s\S]*points[\s\S]*wins?[\s\S]*won/.test(t), t)
    ok('…nine badges, with how far to go', await p.locator('[data-testid^=badge-]').count() === 9 && /of 10 people/.test(await text(p.locator('[data-testid=badge-social]'))))
  })
  {
    const p = ph.page
    await p.locator('[data-testid=edit-nickname]').click(); await p.fill('[data-testid=nickname-input]', 'Ace'); await shot(p, 'profile-nickname-ph', false); await p.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1500)
    ok('…a new nickname saves and shows', sql(`select nickname from profiles where id = '${alice.id}'`) === 'Ace' && /ACE/i.test(await text(p.locator('[data-testid=player-hero] h1'))))
    ok('…after a recorded match, the level comes from results', /from your results/.test(await text(p.locator('[data-testid=edit-level]'))), await text(p.locator('[data-testid=edit-level]')).catch(e => String(e)))
    sql(`${R} update profiles set wins = 0, losses = 0 where id = '${alice.id}'`); await visit(p, `/players/${alice.id}`)
    await p.locator('[data-testid=edit-level]').click(); await p.locator('[data-testid=level-advanced]').click(); await shot(p, 'profile-level-ph', false); await p.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1500)
    ok('…before one, they set it themselves', sql(`select skill_level || skill_rating from profiles where id = '${alice.id}'`).startsWith('advanced4.5'))
  }
  await both(`/players/${X[1].id}`, 'other', async (p, k) => ok(`Someone else's profile (${k}): Invite to a game, and none of my settings`, await p.locator('[data-testid=invite-to-game]').count() === 1 && await p.locator('[data-testid=your-details]').count() === 0 && await p.locator('[data-testid=photo-pick]').count() === 0))
  if (process.env.PICS) {
    const d = await open(b, 'desk', { viewport: { width: 1280, height: 860 } }); await visit(d.page, '/tournaments'); await shot(d.page, 'compete-desk-pc')
    sql(`${R} update tournaments set status = 'cancelled', signup_open = false where name like 'NL %'; delete from open_match_players where match_id in (select id from open_matches where notes like 'nl-test%'); delete from open_matches where notes like 'nl-test%'`)
    await visit(ph.page, '/find-a-game'); await shot(ph.page, 'play-empty-ph'); await visit(ph.page, '/contact'); console.log('OUT', (await text(ph.page.locator('body'))).match(/The quickest way[\s\S]{0,160}/i)?.[0])
  }
  ok('No page errors', errs.flat().length === 0, errs.flat().join(' | '))
} catch (e) { ok('Ran to the end', false, String(e).slice(0, 600)) } finally {
  clean(); sql(`${R} update profiles set nickname = nullif('${was[0]}', ''), skill_rating = ${was[1]}, skill_level = nullif('${was[2]}', ''), wins = ${was[3]}, losses = ${was[4]}, ranking_points = ${was[5]} where id = '${alice.id}'`)
}
await done(b)
