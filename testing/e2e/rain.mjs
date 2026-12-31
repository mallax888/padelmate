// Rain alerts: a stand-in forecast (OPEN_METEO_URL) makes an outdoor game look wet. The 15-minute job alerts the
// players once; Home offers See my options / Keep it; the options page moves indoors, to a drier time, or cancels
// with a full refund; guests can't change the game; the club's rain switch is respected.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
import http from 'node:http'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna', NOTE = 'rain-test', TZ = 'Pacific/Auckland'
const local = ms => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) } }
// A game 8–26 hours from now, starting between 7am and 8pm club time.
const slot = [...Array(19).keys()].map(i => local(Date.now() + (8 + i) * 3600000)).find(s => s.hour >= 7 && s.hour <= 20)
const day = n => sql(`select to_char((now() at time zone '${TZ}')::date + ${n}, 'YYYY-MM-DD')`)
const dates = [0, 1, 2, 3, 4, 5, 6, 7].map(day)
const wetDates = new Set(dates.filter(d => d <= slot.date)) // wet up to and including the game day, dry after
const hh = h => `${String(h).padStart(2, '0')}:00`

const stub = http.createServer((req, res) => {
  const H = { time: [], temperature_2m: [], precipitation_probability: [], weather_code: [], wind_speed_10m: [], is_day: [] }
  dates.forEach(d => { for (let h = 0; h < 24; h++) {
    const wet = wetDates.has(d)
    H.time.push(`${d}T${hh(h)}`); H.temperature_2m.push(wet ? 15 : 22); H.precipitation_probability.push(wet ? 80 : 5)
    H.weather_code.push(wet ? 63 : 1); H.wind_speed_10m.push(14); H.is_day.push(h >= 6 && h < 21 ? 1 : 0)
  } })
  res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ hourly: H }))
}).listen(54399, '127.0.0.1')

// Two courts with nothing else booked that day, so only this game is outdoor and the indoor one is free.
const courts = sql(`select c.id from courts c where c.venue_slug = '${CLUB}' and c.is_active and not exists (select 1 from bookings b where b.court_id = c.id and b.date = '${slot.date}' and b.status in ('pending', 'confirmed', 'blocked') and b.notes is distinct from '${NOTE}') order by c.name limit 2`).split('\n')
const [outC, inC] = courts
const was = sql(`select id || ':' || is_indoor from courts where id in ('${outC}', '${inC}')`).split('\n')
const rule = sql(`select coalesce(free_hours::text, '') || ':' || rain_refund from cancellation_rules where venue_slug = '${CLUB}'`)
const TEST = `(select id from bookings where notes = '${NOTE}')`
const clean = () => {
  sql(`delete from game_chat_messages where booking_id in ${TEST}; delete from booking_splits where booking_id in ${TEST}; delete from bookings where notes = '${NOTE}';
    delete from notifications where split_part(type, ':', 1) in ('rain_alert', 'booking_moved_indoors')`)
  for (const w of was) { const [id, ind] = w.split(':'); sql(`update courts set is_indoor = ${ind === 't' || ind === 'true'} where id = '${id}'`) }
  if (!rule) sql(`delete from cancellation_rules where venue_slug = '${CLUB}'`)
  else { const [fh, rr] = rule.split(':'); sql(`update cancellation_rules set free_hours = ${fh || 24}, rain_refund = ${rr === 't' || rr === 'true'} where venue_slug = '${CLUB}'`) }
}
clean()
sql(`update courts set is_indoor = false where id = '${outC}'; update courts set is_indoor = true where id = '${inC}'`)
const who = ['cara', 'ben', 'alice'].find(k => sql(`select count(*) from bookings where user_id = '${PEOPLE[k].id}' and status <> 'cancelled'
  and (date < '${slot.date}' and date >= '${dates[0]}' or (date = '${slot.date}' and start_time < '${hh(slot.hour)}'))`) === '0') ?? 'cara'
const guest = ['ben', 'alice', 'cara'].find(k => k !== who)
const start = hh(slot.hour), end = `${String(slot.hour + 1).padStart(2, '0')}:30`
const id = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  values ('${PEOPLE[who].id}', '${outC}', '${slot.date}', '${start}', '${end}', 90, 'confirmed', 80, 'card', '${NOTE}') returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${PEOPLE[who].id}', '${PEOPLE[guest].id}', 20, 'pending')`)
const cron = () => fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json())
const alerts = () => Number(sql(`select count(*) from notifications where split_part(type, ':', 1) = 'rain_alert' and user_id in ('${PEOPLE[who].id}', '${PEOPLE[guest].id}')`))

// 1. The job
let j = await cron()
ok('The 15-minute job sends a rain alert', (j.rainAlerts ?? 0) >= 1, JSON.stringify(j))
ok('…recorded once for the game', sql(`select rain_pct from rain_alerts where booking_id = '${id}'`) === '80')
ok('…to the booker and the player on a share', alerts() === 2)
ok('…and posted in the game chat', /Rain is likely at .* \(80%\)/.test(sql(`select body from game_chat_messages where booking_id = '${id}' and kind = 'update' order by created_at desc limit 1`)))
await cron()
ok('Running the job again sends nothing more', alerts() === 2)

// 2. Home
const b = await chromium.launch()
const h = await open(b, who, devices['iPhone SE']); const p = h.page
await visit(p, '/home')
await p.locator('[data-testid=weather-options]:visible').waitFor({ timeout: 10000 }).catch(() => {})
ok('Home: the weather card offers See my options and Keep it', await p.locator('[data-testid=weather-options]:visible').count() === 1 && await p.locator('[data-testid=weather-keep]:visible').count() === 1)
ok('…on an orange card', (await p.locator('[data-testid=game-weather]:visible').getAttribute('data-tone')) === 'warn')
await p.locator('[data-testid=weather-keep]:visible').click()
await p.locator('[data-testid=weather-kept]:visible').waitFor({ timeout: 8000 }).catch(() => {})
ok('Keep it: the card says we will check again', await p.locator('[data-testid=weather-kept]:visible').count() === 1 && sql(`select choice from rain_alerts where booking_id = '${id}'`) === 'keep')
await visit(p, '/home')
await p.locator('[data-testid=game-weather]:visible').waitFor({ timeout: 10000 }).catch(() => {})
ok('…and still says so after a reload', await p.locator('[data-testid=weather-kept]:visible').count() === 1)

// 3. The options page: move indoors
await visit(p, `/rain/${id}`)
await p.locator('[data-testid=rain-options]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Options page: rain at a glance', /Rain is likely at/.test(await p.locator('[data-testid=rain-summary] [role=heading]').innerText().catch(() => '')) && await p.locator('[data-testid=rain-hours] > div').count() >= 2)
ok('…Move indoors names the free indoor court', /\(indoor\) is free at .* same price/.test(await p.locator('[data-testid=rain-indoor]').innerText()) && /Free\b/.test(await p.locator('[data-testid=rain-indoor]').innerText()))
ok('…a drier day is suggested', /looks dry at/.test(await p.locator('[data-testid=rain-drier]').innerText()))
ok('…cancel offers a full refund', /full refund/i.test(await p.locator('[data-testid=rain-cancel]').innerText()))
ok('…it remembers they chose to keep it', await p.locator('[data-testid=rain-kept]').count() === 1)
const fits = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
ok('…fits a small phone', fits)
await p.locator('[data-testid=rain-indoor] button').click()
await p.locator('[data-testid=rain-done]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Move indoors: done, on the indoor court', (await p.locator('[data-testid=rain-done]').getAttribute('data-state').catch(() => '')) === 'indoor' && sql(`select c.is_indoor from bookings b join courts c on c.id = b.court_id where b.id = '${id}'`) === 't')
ok('…the other player is told', sql(`select count(*) from notifications where split_part(type, ':', 1) = 'booking_moved_indoors' and user_id = '${PEOPLE[guest].id}'`) !== '0')
ok('…and the chat says so', /Moved indoors/.test(sql(`select body from game_chat_messages where booking_id = '${id}' and kind = 'update' order by created_at desc limit 1`)))

// 4. Guests see what's happening but can't change it
sql(`update bookings set court_id = '${outC}' where id = '${id}'; update rain_alerts set choice = null where booking_id = '${id}'`)
const g = await open(b, guest, devices['iPhone SE'])
await visit(g.page, `/rain/${id}`)
await g.page.locator('[data-testid=rain-guest]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Guest: sees who can change it, and no buttons', await g.page.locator('[data-testid=rain-guest]').count() === 1 && await g.page.locator('[data-testid=rain-options]').count() === 0)
const gr = await g.page.evaluate(async i => (await fetch('/api/rain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: i, action: 'cancel' }) })).status, id)
ok('…and the server refuses if they try', gr === 403)

// 5. A drier time, even inside the club's free-cancellation window
sql(`insert into cancellation_rules (venue_slug, free_hours) values ('${CLUB}', 48) on conflict (venue_slug) do update set free_hours = 48`)
const move = (body) => p.evaluate(async x => { const r = await fetch('/api/reschedule-booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { s: r.status, j: await r.json() } }, body)
const dry = dates.filter(d => d > slot.date && !wetDates.has(d))
const busy = d => Number(sql(`select count(*) from bookings where court_id = '${outC}' and date = '${d}' and status in ('pending', 'confirmed', 'blocked') and start_time < '${end}' and end_time > '${start}'`)) > 0
const later = dry.find(d => !busy(d)) // a dry day with the court free at that time
let m = await move({ bookingId: id, newDate: later, newStartTime: start })
ok('Without rain the usual window applies', m.s === 400)
// Someone else has that exact time on the drier day: it says so, and the game stays where it is.
const other = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${PEOPLE[guest].id}', '${outC}', '${later}', '${start}', '${end}', 90, 'confirmed', 80, 'card', '${NOTE}') returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
m = await move({ bookingId: id, newDate: later, newStartTime: start, rain: true })
ok('A time someone else has: “just been taken”, and nothing moves', m.s >= 400 && /just been taken/.test(m.j.error ?? '') && sql(`select date from bookings where id = '${id}'`) === slot.date, JSON.stringify(m))
sql(`delete from bookings where id = '${other}'`)
m = await move({ bookingId: id, newDate: later, newStartTime: start, rain: true })
ok('With rain likely, a drier time is allowed', m.s === 200 && sql(`select date from bookings where id = '${id}'`) === later, JSON.stringify(m))
await visit(p, `/rain/${id}`)
ok('…and the page says it moved', (await p.locator('[data-testid=rain-done]').getAttribute('data-state').catch(() => '')) === 'moved')
m = await move({ bookingId: id, newDate: slot.date, newStartTime: start, rain: true })
ok('…but not when the game is already dry', m.s === 400)
sql(`update bookings set date = '${slot.date}' where id = '${id}'; update rain_alerts set choice = null where booking_id = '${id}'`)

// 6. Cancel with a full refund, and the club's switch
sql(`update cancellation_rules set rain_refund = false where venue_slug = '${CLUB}'`)
await visit(p, `/rain/${id}`)
ok('Club set to usual rules: no free rain cancellation offered', /usual cancellation rules/.test(await p.locator('[data-testid=rain-cancel]').innerText().catch(() => '')))
const cr = await p.evaluate(async i => (await fetch('/api/rain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: i, action: 'cancel' }) })).status, id)
ok('…and the server agrees', cr === 400 && sql(`select status from bookings where id = '${id}'`) === 'confirmed')
sql(`update cancellation_rules set rain_refund = true where venue_slug = '${CLUB}'`)
await visit(p, `/rain/${id}`)
await p.locator('[data-testid=rain-cancel] button').first().click()
ok('Cancel asks once more', await p.locator('[data-testid=rain-cancel-confirm]').count() === 1)
await p.locator('[data-testid=rain-cancel-confirm] button').first().click()
await p.locator('[data-testid=rain-done]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Cancelled because of rain', (await p.locator('[data-testid=rain-done]').getAttribute('data-state').catch(() => '')) === 'cancelled' && sql(`select status from bookings where id = '${id}'`) === 'cancelled')
ok('…the share is withdrawn or refunded, not left owing', sql(`select status from booking_splits where booking_id = '${id}'`) !== 'pending')

// 7. The club setting
const o = await open(b, 'owner')
const set = v => o.page.evaluate(async x => (await fetch('/api/admin/cancellation-rule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) })).status, { venueSlug: CLUB, rainRefund: v })
ok('Investor can switch rain refunds off', await set(false) === 200 && sql(`select rain_refund from cancellation_rules where venue_slug = '${CLUB}'`) === 'f')
ok('…and on again', await set(true) === 200 && sql(`select rain_refund from cancellation_rules where venue_slug = '${CLUB}'`) === 't')

clean(); stub.close()
await done(b)
