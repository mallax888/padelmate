// The club TV address: the club screen between tournaments (events with spots left, free courts, a QR code that
// knows about tonight), "starting soon" 30 minutes before, switching to the live board by itself, taking turns when
// two run at once, the champion screen then back, dimming after closing, and the Club TV card in Club settings.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const SLUG = 'auckland-takapuna'
const post = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [url, body])
const get = (page, url) => page.evaluate(async u => (await fetch(u, { cache: 'no-store' })).json(), url)
const frag = async () => (await fetch(`${BASE}/tv/${SLUG}?fragment=1`)).text()
sql(`delete from tournaments where name like 'TV Club %'`)
// One left running, or just won, by another test would (rightly) take over the club's screen.
sql(`update tournaments set status = 'completed' where venue_slug = '${SLUG}' and status = 'in_progress';
  update tournament_matches set completed_at = now() - interval '3 hours' where completed_at is not null and tournament_id in (select id from tournaments where venue_slug = '${SLUG}')`)
const savedHours = sql(`select coalesce(hours::text, 'null') from venue_settings where venue_slug = '${SLUG}'`)
const savedShow = sql(`select coalesce(tv_screen::text, 'null') from venue_settings where venue_slug = '${SLUG}'`)
const allDay = JSON.stringify(Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, { open: '00:00', close: '24:00' }])))
sql(`update venue_settings set hours = '${allDay}'::jsonb, tv_screen = null where venue_slug = '${SLUG}'`)
const today = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const tomorrow = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + 1, 'YYYY-MM-DD')`)
const inMin = n => sql(`select to_char((now() at time zone 'Pacific/Auckland') + interval '${n} minutes', 'HH24:MI')`)

const b = await chromium.launch()
const o = await open(b, 'owner'); const op = o.page
const make = async (name, date) => {
  const r = await post(op, '/api/tournaments', { name, format: 'americano', venueSlug: SLUG, date, courtIds: ['tak-1', 'tak-2'], pointsToWin: 8, totalRounds: 2,
    settings: { scoring: 'both', live: true, roundMinutes: 15 }, playerIds: [PEOPLE.alice.id, PEOPLE.ben.id, PEOPLE.cara.id], guestNames: ['Dan Kay', 'Eve West', 'Finn Jones', 'Grace Ross', 'Hugo Tate'] })
  return r.j.id
}

// The club screen, signed out
const tomorrowId = await make('TV Club Saturday Social', tomorrow)
sql(`update tournaments set signup_open = true, max_players = 12, start_time = '09:00' where id = '${tomorrowId}'`)
let h = await frag()
ok('Club screen: opens without signing in', /data-testid="tv-club"/.test(h))
ok('…lists the coming event with its spots left', /TV Club Saturday Social/.test(h) && /4 spots left/.test(h) && /TOMORROW/.test(h), h.match(/tv-event[^]*?<\/div><\/div><\/div>/)?.[0]?.slice(0, 200))
ok('…shows free courts today (or says it is full)', /data-testid="tv-free"/.test(h))
ok('…and a QR code to book a court when nothing is on tonight', /data-testid="tv-qr"/.test(h) && /Book a court/.test(h) && /<svg/.test(h))
ok('Unknown club: not found', (await fetch(`${BASE}/tv/nowhere-club`)).status === 404)

// Tonight's event with room: the QR code opens it
const tonightId = await make('TV Club Tonight', today)
sql(`update tournaments set signup_open = true, max_players = 10, start_time = '${inMin(180)}' where id = '${tonightId}'`)
h = await frag()
ok("QR code: opens tonight's event when it has spots", /Join TV Club Tonight/.test(h) && /2 spots left/.test(h))
sql(`update tournaments set members_only = true where id = '${tonightId}'`)
ok('…but not a members-only event', /Book a court/.test(await frag()))
sql(`update tournaments set members_only = false where id = '${tonightId}'`)

// Settings: the club team switches parts off
await visit(op, `/admin/setup?venue=${SLUG}&open=club-tv`)
await op.locator('[data-testid=club-tv-settings]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Club settings: the Club TV card shows the address', (await op.locator('[data-testid=club-tv-address]').innerText().catch(() => '')).endsWith(`/tv/${SLUG}`))
await op.locator('[data-testid=tv-show-events]').click(); await op.waitForTimeout(800)
ok('…switching off Upcoming events saves', sql(`select tv_screen->>'events' from venue_settings where venue_slug = '${SLUG}'`) === 'false')
ok('…and the screen drops them', !/data-testid="tv-event"/.test(await frag()))
await op.locator('[data-testid=tv-show-events]').click(); await op.waitForTimeout(800)
const desk = await open(b, 'desk')
ok('Managers can change it too', (await post(desk.page, '/api/admin/club-tv', { venueSlug: SLUG, show: { events: true, courts: true, qr: true } })).s === 200)
const al = await open(b, 'alice')
ok('…players cannot', (await post(al.page, '/api/admin/club-tv', { venueSlug: SLUG, show: { qr: false } })).s >= 400)

// 30 minutes before: starting soon, on a TV left on the club address
sql(`update tournaments set start_time = '${inMin(20)}' where id = '${tonightId}'`)
const tvCtx = await b.newContext({ viewport: { width: 1280, height: 720 } }); const tv = await tvCtx.newPage()
await tv.goto(`${BASE}/tv/${SLUG}`)
ok('Starting soon: the countdown and who is in', await tv.locator('[data-testid=tv-soon]').count() === 1 && /Starting soon/i.test(await tv.locator('#board').innerText()) && /\b(19|20|21) ?min/i.test(await tv.locator('#board').innerText()))
ok('…with a QR code for the last spots', /Scan to grab one/.test(await tv.locator('#board').innerText()))
ok('…fills the screen with no scroll bars', await tv.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight))

// The organiser starts it: the TV switches to the live board by itself
await post(op, '/api/tournaments/generate', { tournamentId: tonightId })
await tv.locator('[data-testid=live-court]').first().waitFor({ timeout: 20000 }).catch(() => {})
ok('Started: the TV switches to the live board by itself', await tv.locator('[data-testid=live-court]').count() === 2 && /LIVE/.test(await tv.locator('[data-testid=live-pill]').innerText().catch(() => '')))

// Two at once: they take turns
await post(op, '/api/tournaments/generate', { tournamentId: tomorrowId })
h = await frag()
ok('Two running at once: they take turns ("event 1 of 2")', /data-testid="tv-turn"/.test(h) && /EVENT [12] OF 2/.test(h))
sql(`update tournaments set status = 'draft', current_round = 0 where id = '${tomorrowId}'`)
sql(`delete from tournament_matches where tournament_id = '${tomorrowId}'`)

// Finish: the champion screen, then back to the club screen after 20 minutes
for (let i = 0; i < 4; i++) {
  const st = await get(op, `/api/tournaments/live?id=${tonightId}`)
  if (st.status === 'completed') break
  for (const c of st.courts.filter(c => !c.done)) await post(op, '/api/tournament-match-score', { matchId: c.matchId, team1Score: 5, team2Score: 3 })
  const st2 = await get(op, `/api/tournaments/live?id=${tonightId}`)
  if (st2.status !== 'completed' && st2.round === st.round) await post(op, '/api/tournaments/generate', { tournamentId: tonightId })
}
await tv.locator('[data-testid=live-winner]').waitFor({ timeout: 15000 }).catch(() => {})
ok('Finished: the champion screen', await tv.locator('[data-testid=live-winner]').count() === 1)
sql(`update tournament_matches set completed_at = now() - interval '25 minutes' where tournament_id = '${tonightId}'`)
h = await frag()
ok('…20 minutes later: back to the club screen, with the champion on it', /data-testid="tv-club"/.test(h) && /champion/i.test(h) && /TV Club Tonight/.test(h))

// After closing: the screen dims to the clock
const dow = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(today + 'T12:00:00Z').getUTCDay()]
sql(`update venue_settings set hours = jsonb_set(hours, '{${dow}}', 'null'::jsonb) where venue_slug = '${SLUG}'`)
h = await frag()
ok('Closed: the screen dims to the clock and logo', /data-testid="tv-night"/.test(h) && /id="clock"/.test(h) && !/tv-qr/.test(h))

sql(`delete from tournaments where name like 'TV Club %'`)
sql(`update venue_settings set hours = ${savedHours === 'null' ? 'null' : `'${savedHours}'::jsonb`}, tv_screen = ${savedShow === 'null' ? 'null' : `'${savedShow}'::jsonb`} where venue_slug = '${SLUG}'`)
await done(b)
