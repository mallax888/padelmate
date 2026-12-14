// Players list for players: level and games played on one quiet line, points on the right, rank by Points or
// Games played, and How levels work. Games count once finished, at any club, as booker or joined player.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const NOTE = 'levels-test'
const clean = () => sql(`delete from booking_splits where booking_id in (select id from bookings where notes = '${NOTE}'); delete from bookings where notes = '${NOTE}'`)
clean()
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name limit 1`)
// Ben: 16 finished games as booker (Silver). Cara joins 5 of them (Bronze). One future game and one no-show don't count.
const ids = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  select '${PEOPLE.ben.id}', '${court}', (now() at time zone 'Pacific/Auckland')::date - 20 - g, '05:00', '06:00', 60, 'confirmed', 60, 'card', '${NOTE}' from generate_series(1, 16) g returning id`).split('\n').filter(l => /^[0-9a-f-]{36}$/.test(l))
for (const id of ids.slice(0, 5)) sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}', 20, 'paid')`)
sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, no_show_at) values
  ('${PEOPLE.ben.id}', '${court}', (now() at time zone 'Pacific/Auckland')::date - 40, '05:00', '06:00', 60, 'confirmed', 60, 'card', '${NOTE}', now()),
  ('${PEOPLE.ben.id}', '${court}', (now() at time zone 'Pacific/Auckland')::date + 3, '05:00', '06:00', 60, 'confirmed', 60, 'card', '${NOTE}', null)`)

const b = await chromium.launch()
const a = await open(b, 'alice', { viewport: { width: 390, height: 844 } }); const p = a.page
await visit(p, '/players')
const row = who => p.locator('[data-testid=player-row]').filter({ hasText: who }).first().innerText().catch(() => '')
const ben = await row('Ben'), cara = await row('Cara')
ok('Ben: Silver · 16 games (no-show and future game left out)', /Silver\s*·\s*16 games/.test(ben), ben.replace(/\s+/g, ' '))
ok('Cara: Bronze · games she joined count too', /Bronze\s*·\s*\d+ games/.test(cara), cara.replace(/\s+/g, ' '))
ok('Points on the right of each row', /pts/.test(ben))
ok('You are marked (you)', /\(you\)/.test(await p.locator('[data-testid=players-list]').innerText()))
await p.locator('[data-testid=rank-games]').click()
const first = await p.locator('[data-testid=player-row]').first().innerText()
ok('Games played: ranks by games, Ben first', /Ben/.test(first) && /16\s*games/.test(first), first.replace(/\s+/g, ' '))
await p.locator('[data-testid=levels-help]').click()
const help = await p.locator('[data-testid=levels-sheet]').innerText().catch(() => '')
ok('How levels work: Bronze 5, Silver 15, Gold 50, Platinum 100', /Bronze[\s\S]*5 games[\s\S]*Silver[\s\S]*15 games[\s\S]*Gold[\s\S]*50 games[\s\S]*Platinum[\s\S]*100 games/.test(help))
// Ben's profile: his level and games in the header, and the badges he has earned.
await visit(p, `/players/${PEOPLE.ben.id}`)
ok('Profile header: Silver · 16 games', /Silver\s*·\s*16 games/.test(await p.locator('[data-testid=player-games]').innerText().catch(() => '')))
const earned = async k => p.locator(`[data-testid=badge-${k}]`).getAttribute('data-earned').catch(() => null)
ok('Badges: First game, 10 games and Early bird earned (all at 5 am)', (await earned('first')) === 'yes' && (await earned('ten')) === 'yes' && (await earned('early')) === 'yes')
ok('…50 and 100 games not yet, with how far to go', (await earned('fifty')) === 'no' && /34 games to go/.test(await p.locator('[data-testid=badge-fifty]').innerText()))
ok('…a count of earned badges', /Badges · \d of 9/i.test(await p.locator('[data-testid=badges]').innerText()))
ok('Nothing runs off the side on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1))
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))
clean()
await done(b)
