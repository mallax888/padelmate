// The app's clock (database 088) and the 2-hour reminder: everyone in the game is told once, a late clock still
// catches up, the database's key opens the jobs and nothing else does, the backup stands down while the clock works,
// and the people running PadelTech hear if it stops.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'
const psql = a => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', ...a]).toString().trim()
const sql = q => psql(['-c', q])
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const { alice, ben, cara, desk, owner } = PEOPLE
const OUT = '/tmp/padelmate-outbox', JOB = '/api/cron/booking-reminders', SECRET = { authorization: 'Bearer cron_test_padelmate' }
const hit = async (path, headers = {}) => { const r = await fetch(BASE + path, { headers }); return { status: r.status, body: await r.json().catch(() => ({})) } }
const read = ext => fs.existsSync(OUT) ? fs.readdirSync(OUT).filter(f => f.endsWith(ext)).map(f => JSON.parse(fs.readFileSync(`${OUT}/${f}`, 'utf8'))) : []
const alerts = (id, game) => read('.push').filter(p => p.user === id && p.url?.includes(game))
const mails = (to, game) => read('.json').filter(m => [].concat(m.to).includes(to) && m.html.includes(game))
const courts = sql(`select id from courts where venue_slug ~ '^(auckland|wellington|christchurch)' and is_active order by venue_slug <> 'auckland-takapuna', venue_slug, name`).split('\n')
const clean = () => sql(`set session_replication_role = replica; delete from open_match_players where match_id in (select id from open_matches where notes = 'on-time'); delete from open_matches where notes = 'on-time';
  delete from booking_splits where booking_id in (select id from bookings where notes = 'on-time'); delete from bookings where notes = 'on-time'; delete from push_subscriptions where endpoint like 'https://on-time.test/%'; delete from notifications where type = 'timer_late'`)
// A game starting `mins` from now on the club's clock, booked `age` minutes ago.
const game = (mins, { court = 0, age = 2000, paid = true } = {}) => {
  const [d, t] = sql(`select to_char((now() at time zone 'Pacific/Auckland') + interval '${mins} minutes', 'YYYY-MM-DD|HH24:MI')`).split('|')
  return pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes, created_at)
    values ('${alice.id}', '${courts[court % courts.length]}', '${d}', '${t}', case when '${t}'::time > '22:58' then '23:59'::time else ('${t}'::time + interval '1 hour')::time end, 60, 'confirmed', 48, 'card', ${paid ? `'pi_on_time_${mins}'` : 'null'}, 'on-time', now() - interval '${age} minutes') returning id`))
}
clean(); fs.rmSync(OUT, { recursive: true, force: true })
const b = await chromium.launch()
try {
  // 1. Everyone in the game: Alice booked, Ben owes a share, Cara paid hers, Desk joined through Open play, Owner said no.
  const g = game(120)
  sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${g}', '${alice.id}', '${ben.id}', 12, 'pending'), ('${g}', '${alice.id}', '${cara.id}', 12, 'paid')`)
  sql(`set session_replication_role = replica; insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${g}', '${alice.id}', '${owner.id}', 12, 'cancelled')`)
  const m = pick(sql(`set session_replication_role = replica; insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, skill_min, skill_max, notes, alerted_at) select id, user_id, 'auckland-takapuna', court_id, date, start_time, end_time, 0, 7, 'on-time', now() from bookings where id = '${g}' returning id`))
  sql(`set session_replication_role = replica; insert into open_match_players (match_id, player_id, status) values ('${m}', '${alice.id}', 'accepted'), ('${m}', '${desk.id}', 'accepted')`)
  sql(`insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ('${cara.id}', 'https://on-time.test/cara', 'x', 'x')`)
  const late = game(70, { court: 1 }), fresh = game(75, { court: 2, age: 3 }), unpaid = game(118, { court: 3, age: 10, paid: false }), far = game(170, { court: 4 })
  const two = await Promise.all([hit(JOB, SECRET), hit(JOB, SECRET)])
  ok('Two runs at the same moment both finish', two.every(r => r.status === 200), JSON.stringify(two.map(r => r.status)))
  for (const [who, p] of Object.entries({ alice, ben, cara, desk })) ok(`${who} gets the alert, once`, alerts(p.id, g).length === 1, String(alerts(p.id, g).length))
  ok('Someone taken off the game gets nothing', alerts(owner.id, g).length === 0)
  const toBen = alerts(ben.id, g)[0], toAlice = alerts(alice.id, g)[0]
  ok('It names the others', /^Court .+ with .*Ben/.test(toAlice?.body ?? '') && !/Alice/.test(toAlice?.body ?? ''), toAlice?.body)
  ok('Ben is told his share is still to pay, the others are not', /Your \$12\.00 share is still to pay/.test(toBen?.body ?? '') && !/share/.test(toAlice?.body ?? ''), toBen?.body)
  ok('Emails: the booker, and those whose phone gets no alerts', mails(alice.email, g).length === 1 && mails(ben.email, g).length === 1 && mails(cara.email, g).length === 0, [alice, ben, cara].map(p => mails(p.email, g).length).join())
  ok('Ben\u2019s email has his share and a pay button', /Your share to pay/.test(mails(ben.email, g)[0]?.html ?? '') && /Pay your share/.test(mails(ben.email, g)[0]?.html ?? ''))
  if (process.env.SHOT) for (const [n, p] of [['alice', alice], ['ben', ben]]) { const pg = await b.newPage({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 }); await pg.setContent(mails(p.email, g)[0].html); console.log(`PIC|mail-${n}.png|${(await pg.screenshot({ fullPage: true })).toString('base64')}`); await pg.close() }

  // 2. A clock that missed the slot catches up; a game just booked, one nobody has paid for, and one later on wait.
  ok('A game whose slot was missed is still reminded, with its time', alerts(alice.id, late).length === 1 && /^Court time at /.test(alerts(alice.id, late)[0].title), JSON.stringify(alerts(alice.id, late)))
  ok('Someone who booked minutes ago isn\u2019t nagged', alerts(alice.id, fresh).length === 0)
  ok('No reminder for a court nobody has paid for', alerts(alice.id, unpaid).length === 0 && sql(`select reminder_sent_at is null from bookings where id = '${unpaid}'`) === 't')
  ok('A game further off waits its turn', alerts(alice.id, far).length === 0)
  await hit(JOB, SECRET); ok('The next run tells nobody again', alerts(alice.id, g).length === 1 && alerts(ben.id, g).length === 1)
  sql(`update bookings set date = date + 9 where id = '${late}'`)
  ok('A game moved to another day will be reminded again', sql(`select reminder_sent_at is null from bookings where id = '${late}'`) === 't' && sql(`select reminder_sent_at is null from bookings where id = '${g}'`) === 'f')

  // 3. The alert opens Ben's game.
  const bp = await open(b, 'ben', { viewport: { width: 375, height: 667 } })
  await bp.page.goto(BASE + toBen.url, { waitUntil: 'networkidle' })
  ok('Tapping it opens the game for a friend too', /Court/.test(await bp.page.locator('main').innerText()) && /12\.00/.test(await bp.page.locator('body').innerText()))

  // 4. Who may start a job.
  const key = sql(`select key from app_timer`)
  ok('The database\u2019s key starts a job', (await hit(JOB, { 'x-timer-key': key })).status === 200)
  ok('A wrong key doesn\u2019t, nor does an empty one', (await hit(JOB, { 'x-timer-key': key.slice(0, -1) + '0x' })).status === 401 && (await hit(JOB, { 'x-timer-key': '' })).status === 401)
  const api = await bp.page.evaluate(async () => {
    const t = JSON.parse(Object.entries(localStorage).find(([k]) => /auth-token/.test(k))?.[1] ?? 'null')?.access_token
      ?? (() => { const c = document.cookie.split('; ').filter(x => /auth-token/.test(x)).map(x => decodeURIComponent(x.split('=').slice(1).join('='))).join(''); try { return JSON.parse(c.startsWith('base64-') ? atob(c.slice(7).replace(/-/g, '+').replace(/_/g, '/')) : c).access_token } catch { return null } })()
    return t
  })
  const anon = fs.readFileSync('.env.local', 'utf8').match(/ANON_KEY=(.+)/)[1]
  const rest = async (path, body) => { const r = await fetch(`http://localhost:54321/rest/v1/${path}`, { method: body ? 'POST' : 'GET', headers: { apikey: anon, authorization: `Bearer ${api ?? anon}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { s: r.status, t: await r.text() } }
  ok('(signed in as a player for the next checks)', !!api)
  const k = await rest('app_timer?select=key'), runs = await rest('timer_runs?select=job'), beat = await rest('rpc/timer_beat', { p_job: 'booking-reminders' }), run = await rest('rpc/run_app_job', { p_job: 'booking-reminders' })
  ok('A player can\u2019t read the key or the run times, or start anything', !k.t.includes(key) && [k, runs, beat, run].every(x => x.s >= 400), JSON.stringify([k, runs, beat, run].map(x => x.s)))

  // 5. The backup stands down while the clock works, and steps in and says so when it stops.
  const B = `${JOB}?backup=1`
  ok('Backup stands down while the clock is on time', /on time/.test((await hit(B, SECRET)).body.skipped ?? ''))
  sql(`update timer_runs set last_at = now() - interval '7 hours' where job = 'booking-reminders'`)
  const back = await hit(B, SECRET), notes = () => sql(`select user_id || '|' || message from notifications where type = 'timer_late'`).split('\n').filter(Boolean)
  ok('Backup runs the job when the clock has stopped', back.status === 200 && 'remindersSent' in back.body, JSON.stringify(back.body))
  ok('The person running PadelTech is told, and only them', notes().length === 1 && notes()[0].startsWith(owner.id) && /stopped for 7 hours/.test(notes()[0]), notes().join(' / '))
  sql(`update timer_runs set last_at = now() - interval '7 hours'`); await hit('/api/cron/split-reminders?backup=1', SECRET)
  ok('…once a day at most', notes().length === 1)

  // 6. The Launch checklist shows when the jobs really ran.
  await hit(JOB, { 'x-timer-key': key })
  const o = await open(b, 'owner'), jobs = async () => { await o.page.goto(`${BASE}/platform/launch`, { waitUntil: 'networkidle' }); return o.page.locator('body').innerText() }
  ok('Launch checklist: on time, with when it last ran', /On time\. Last ran/.test(await jobs()))
  if (process.env.SHOT) { const row = o.page.getByText('Scheduled jobs', { exact: true }).first(); await row.scrollIntoViewIfNeeded(); console.log(`PIC|launch.png|${(await o.page.screenshot()).toString('base64')}`) }
  sql(`update timer_runs set last_at = now() - interval '5 hours'`); ok('…and says so when it is late', /Running late\. Last ran 5 hours ago/.test(await jobs()))

  // 7. The database's clock: a stand-in for Supabase's two add-ons, then the real update file again.
  sql(`create schema if not exists cron; create schema if not exists net; create table if not exists cron.job (jobname text primary key, schedule text, command text); create table if not exists cron.job_run_details (end_time timestamptz); create table if not exists net.calls (url text, headers jsonb);
    create or replace function cron.schedule(n text, s text, c text) returns bigint language sql as 'insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command; select 1::bigint';
    create or replace function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint language sql as 'insert into net.calls values (url, headers); select 1::bigint'`)
  psql(['-v', 'ON_ERROR_STOP=1', '-q', '-f', 'supabase/migrations/088_on_time.sql']); psql(['-v', 'ON_ERROR_STOP=1', '-q', '-f', 'supabase/migrations/088_on_time.sql'])
  ok('Running the update twice sets each job once and keeps the key', sql(`select count(*) from cron.job`) === '6' && sql(`select key from app_timer`) === key)
  for (const c of sql(`select command from cron.job order by jobname`).split('\n')) sql(c)
  const calls = sql(`select url || '|' || (headers->>'x-timer-key') from net.calls`).split('\n').map(x => x.split('|'))
  ok('The clock calls the live site for all five jobs', calls.length === 5 && calls.every(([u]) => u.startsWith('https://padelclub-nz.vercel.app/api/cron/')), calls.map(c => c[0]).join(' '))
  const got = await Promise.all(calls.map(([u, h]) => hit(new URL(u).pathname, { 'x-timer-key': h })))
  ok('…and every one of those calls is let in and runs', got.every(r => r.status === 200), got.map(r => r.status).join())
  ok('The key isn\u2019t written in the schedule', !sql(`select string_agg(command, ' ') from cron.job`).includes(key))
} finally { sql(`drop schema if exists cron cascade; drop schema if exists net cascade`); clean() }
await done(b)
