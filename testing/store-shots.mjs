// Makes the App Store (1290 x 2796) and Google Play (1080 x 1920) screenshots in docs/store/screenshots from the real
// app, with made-up players and a made-up club. Run it with:
//   CMD="node testing/store-shots.mjs" testing/run-parallel.sh 1
import { chromium, open, pickDay, PEOPLE, BASE } from './e2e/kit.mjs'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const OUT = 'docs/store/screenshots'; mkdirSync(OUT, { recursive: true })
const CLUB = 'auckland-takapuna', CLUB_NAME = 'Harbourside Padel'
const { alice, ben, cara } = PEOPLE, RUBY = 'a0000000-0000-0000-0000-0000000000f4'
const row = q => sql(`set session_replication_role = replica; ${q}`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const court = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Court 1'`)

// Made-up players
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('${RUBY}','ruby@test.nz','pw12345678','{"full_name":"Ruby Wilson"}') on conflict do nothing`)
for (const [id, name, pts] of [[alice.id, 'Sam Taylor', 42], [ben.id, 'Mia Chen', 36], [cara.id, 'Leo Martin', 30], [RUBY, 'Ruby Wilson', 28]])
  sql(`update profiles set full_name = '${name}', nickname = null, onboarding_completed = true, home_venue_slug = '${CLUB}', skill_level = 'intermediate', skill_rating = 3.5, ranking_points = ${pts} where id = '${id}'`)
// One game in two days, everyone in and paid
sql(`set session_replication_role = replica; delete from booking_splits; delete from open_match_players; delete from open_matches; delete from bookings; delete from notifications`)
const game = row(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id) values ('${alice.id}', '${court}', '${day(2)}', '18:00', '19:30', 90, 'confirmed', 120, 'card', 'pi_store') returning id`)
for (const id of [ben.id, cara.id, RUBY]) sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${game}', '${alice.id}', '${id}', 30, 'paid')`)

// Three open games to join, for Play
const other = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Court 2'`)
for (const [n, start, end, host, guests, type, note] of [[1, '18:30', '20:00', ben.id, [RUBY], 'casual', 'Friendly game, all welcome'], [3, '17:00', '18:30', cara.id, [], 'casual', ''], [4, '09:00', '10:30', RUBY, [ben.id, cara.id], 'competitive', '']]) {
  const g = row(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id) values ('${host}', '${other}', '${day(n)}', '${start}', '${end}', 90, 'confirmed', 120, 'card', 'pi_open${n}') returning id`)
  const m = row(`insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes, status) values ('${g}', '${host}', '${CLUB}', '${other}', '${day(n)}', '${start}', '${end}', 'public', '${type}', 2.5, 4.5, 4, nullif('${note}', ''), 'open') returning id`)
  for (const id of [host, ...guests]) sql(`set session_replication_role = replica; insert into open_match_players (match_id, player_id, status) values ('${m}', '${id}', 'accepted')`)
}

const b = await chromium.launch()
const post = (page, url, body) => page.evaluate(async ([u, x]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return r.json().catch(() => ({})) }, [url, body])
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'dark', isMobile: true, hasTouch: true }
const s = await open(b, 'alice', phone), p = s.page

// A live Americano, part-way through round 2
const o = await open(b, 'owner')
const t = await post(o.page, '/api/tournaments', { name: 'Friday Night Americano', format: 'americano', venueSlug: CLUB, date: day(0), courtIds: ['tak-1', 'tak-2'], pointsToWin: 24, totalRounds: 5,
  settings: { scoring: 'both', live: true, roundMinutes: 15 }, playerIds: [alice.id, ben.id, cara.id, RUBY], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross'] })
await post(o.page, '/api/tournaments/generate', { tournamentId: t.id })
const live = () => o.page.evaluate(async u => (await fetch(u, { cache: 'no-store' })).json(), `/api/tournaments/live?id=${t.id}`)
const SCORES = [[[15, 9], [11, 13]], [[10, 14], [17, 7]], [[13, 9], [8, 11]]] // two rounds finished, the third part-way
for (const [n, round] of SCORES.entries()) for (const [i, c] of (await live()).courts.entries()) {
  await post(o.page, '/api/tournaments/live', { matchId: c.matchId, a: round[i][0], b: round[i][1], version: c.version })
  if (n === 2) continue
  await o.page.goto(`${BASE}/tournaments/${t.id}/score/${c.matchId}`, { waitUntil: 'networkidle' })
  await o.page.click('[data-testid=score-confirm]', { timeout: 10000 }); await o.page.waitForTimeout(700)
}
console.log('live', JSON.stringify(await live()).slice(0, 700))

// Chat
const say = async (who, body) => { const w = await open(b, who); const r = await w.page.evaluate(async ([u, m]) => { const x = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: m, text: m }) }); return `${x.status} ${(await x.text()).slice(0, 120)}` }, [`/api/chat/${game}`, body]); console.log('chat', who, r); await w.ctx.close() }
await say('ben', 'Can\u2019t wait for this one!'); await say('cara', 'I\u2019ll bring the balls'); await say('alice', 'Perfect. See you all at 6'); await say('ben', 'Loser buys the drinks?')

sql(`delete from notifications`)
const shots = {}
const weekday = [3, 4, 5].find(n => ![0, 6].includes(new Date(`${day(n)}T12:00:00Z`).getUTCDay())) // off-peak times too, not a weekend's all peak
const tidy = () => p.evaluate(name => { // the made-up club's name, and nothing half-loaded
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n
  while ((n = w.nextNode())) n.textContent = n.textContent.replace(/Pacific Padel Takapuna/g, name).replace(/\bTakapuna\b/g, 'Harbourside').replace(/Indoor Padel Browns Bay/g, 'Lakeside').replace(/^\s*TA\s*$/, 'HP').replace(/^\s*IN\s*$/, 'LS')
  document.querySelectorAll('[data-testid=install-prompt], iframe').forEach(e => { e.style.display = 'none' })
}, CLUB_NAME)
const shoot = async (key, path, before) => {
  try { await p.goto(BASE + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(700); if (before) await before(); await p.waitForTimeout(500); await tidy(); shots[key] = (await p.screenshot()).toString('base64'); console.log('shot', key, p.url()) }
  catch (e) { console.log('MISSED', key, String(e).slice(0, 200)) }
}
await shoot('home', '/play')
await shoot('book', '/book?club=' + CLUB, async () => { await pickDay(p, weekday); await p.locator('[data-testid=length-dial]').nth(1).click(); await p.waitForTimeout(900) })
await shoot('booking', '/mybookings?open=' + game)
await shoot('find-a-game', '/find-a-game')
await shoot('live-tournament', '/tournaments/' + t.id + '/live')
await shoot('chat', '/chat/' + game)

// The finished pictures: a headline over the app in a phone
const logo = readFileSync('public/brand/logo-dark.png').toString('base64')
const PICS = [
  ['home', ['LET\u2019S', 'PLAY PADEL'], '.', 'Your next game, one tap away.'],
  ['book', ['BOOK IN', 'SECONDS'], '.', 'Every free court at your club.'],
  ['booking', ['SPLIT', 'THE COST'], '.', 'Everyone pays their own share.'],
  ['find-a-game', ['FIND', 'A GAME'], '.', 'Join an open game near you.'],
  ['live-tournament', ['FOLLOW', 'IT LIVE'], '.', 'Tournaments, scored as you play.'],
  ['chat', ['CHAT WITH', 'YOUR GROUP'], '.', 'A chat for every game.'],
]
for (const [store, W, H] of [['apple', 1290, 2796], ['google', 1080, 1920]]) {
  const page = await b.newPage({ viewport: { width: W, height: H } })
  for (const [i, [key, lines, end, sub]] of PICS.entries()) {
    if (!shots[key]) continue
    const phoneW = store === 'apple' ? 1000 : 720, size = store === 'apple' ? 148 : 112
    await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;overflow:hidden;background:linear-gradient(170deg,#2f6fd6 0%,#1d3f8d 46%,#141a22 100%);font-family:Inter,Arial,sans-serif;color:#fff;text-align:center}
      .logo{height:${size * 0.8}px;margin-top:${H * 0.032}px}h1{font-weight:900;font-size:${size}px;line-height:.94;letter-spacing:-.035em;margin-top:${H * 0.014}px}h1 i{font-style:normal;color:#d4f53c}
      p{font-size:${size * 0.34}px;font-weight:600;color:#d6e4ff;margin-top:${H * 0.013}px}.phone{width:${phoneW}px;margin:${H * 0.028}px auto 0;border:${phoneW * 0.018}px solid #0b0f14;border-radius:${phoneW * 0.13}px;overflow:hidden;box-shadow:0 40px 120px rgba(0,0,0,.55),0 0 0 3px #3a4552;background:#262b31;padding-top:${phoneW * 0.055}px}
      .phone img{display:block;width:100%}</style><img class="logo" src="data:image/png;base64,${logo}"><h1>${lines[0]}<br>${lines[1]}<i>${end}</i></h1><p>${sub}</p><div class="phone"><img src="data:image/png;base64,${shots[key]}"></div>`)
    await page.evaluate(() => Promise.all([...document.images].map(x => x.decode())))
    await page.screenshot({ path: `${OUT}/${store}-${i + 1}-${key}.png` })
  }
}
await b.close()
console.log('done', Object.keys(shots).length)
process.exit(Object.keys(shots).length === PICS.length ? 0 : 1)
