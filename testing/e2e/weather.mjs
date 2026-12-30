// Weather on the next game: a stand-in forecast service (OPEN_METEO_URL) feeds the card on Home. Outdoor courts show
// the verdict, three tiles and the MetService link; indoor courts show nothing; rain turns it orange; far-off games wait.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
import http from 'node:http'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna', NOTE = 'weather-test'
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const ymd = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(day)

// The stand-in forecast: fine everywhere, until the test turns on rain from 7pm on the game day.
let wetDay = -1, wetFrom = 19
const stub = http.createServer((req, res) => {
  const H = { time: [], temperature_2m: [], precipitation_probability: [], weather_code: [], wind_speed_10m: [], is_day: [] }
  ymd.slice(0, 8).forEach((d, i) => { for (let h = 0; h < 24; h++) {
    const wet = i === wetDay && h >= wetFrom
    H.time.push(`${d}T${String(h).padStart(2, '0')}:00`); H.temperature_2m.push(wet ? 16.2 : 21.4); H.precipitation_probability.push(wet ? 80 : 10)
    H.weather_code.push(wet ? 61 : 2); H.wind_speed_10m.push(12.3); H.is_day.push(h >= 6 && h < 21 ? 1 : 0)
  } })
  res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ hourly: H }))
}).listen(54399, '127.0.0.1')

// A court free at 6pm tomorrow and the day after (where the test moves the game).
const court = sql(`select c.id from courts c where c.venue_slug = '${CLUB}' and c.is_active and not exists (select 1 from bookings b where b.court_id = c.id and b.date in ('${ymd[1]}', '${ymd[2]}') and b.start_time = '18:00' and b.notes is distinct from '${NOTE}') order by c.name limit 1`)
const wasIndoor = sql(`select is_indoor from courts where id = '${court}'`)
const clean = () => sql(`delete from bookings where notes = '${NOTE}'; update courts set is_indoor = ${wasIndoor === 't' || wasIndoor === 'true'} where id = '${court}'`)
clean()
// Someone with nothing booked before tomorrow evening, so this game is their next one.
const who = ['cara', 'ben', 'alice'].find(k => sql(`select count(*) from bookings where user_id = '${PEOPLE[k].id}' and status <> 'cancelled'
  and (date = '${ymd[0]}' or (date = '${ymd[1]}' and start_time < '18:00'))`) === '0') ?? 'cara'
const id = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  values ('${PEOPLE[who].id}', '${court}', '${ymd[1]}', '18:00', '19:30', 90, 'confirmed', 80, 'card', '${NOTE}') returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
sql(`update courts set is_indoor = false where id = '${court}'`)

const b = await chromium.launch()
const s = await open(b, who, devices['iPhone SE']); const p = s.page
const api = q => p.evaluate(async u => (await fetch(u)).json(), `/api/weather?club=${CLUB}&${q}`)
let j = await api(`date=${ymd[1]}&time=18:00&end=19:30`)
ok('Forecast for tomorrow comes back: the two hours being played', j.state === 'ok' && j.hours?.length === 2 && j.hours[j.at]?.time === '18:00', JSON.stringify(j).slice(0, 200))
ok('…rounded, with rain and wind', j.hours?.[j.at]?.temp === 21 && j.hours?.[j.at]?.rain === 10 && j.hours?.[j.at]?.wind === 12)
ok('…and the link is MetService for Auckland', j.link?.href === 'https://www.metservice.com/towns-cities/locations/auckland' && j.link?.label === 'MetService')
j = await api(`date=${ymd[8]}&time=18:00`)
ok('A game more than a week away waits for the forecast', j.state === 'later' && j.from === ymd[1], JSON.stringify(j))
j = await api(`date=${ymd[0]}&time=bad`)
ok('Bad requests are refused', j.error === 'Invalid request')

await visit(p, '/home')
const card = p.locator('[data-testid=game-weather]:visible')
await card.waitFor({ timeout: 10000 }).catch(() => {})
ok('Outdoor game: the weather card shows on Home', await card.count() === 1)
ok('…with "Great padel weather"', (await p.locator('[data-testid=weather-verdict]:visible').innerText().catch(() => '')) === 'Great padel weather')
ok('…for the day and time of the game', /^\w{3} \d{1,2} \w{3} · 6:00 to 7:30 pm$/.test(await p.locator('[data-testid=weather-when]:visible').innerText().catch(() => '')), await p.locator('[data-testid=weather-when]:visible').innerText().catch(() => ''))
ok('…with a drawn picture, not an emoji', await p.locator('[data-testid=weather-temp]:visible svg').count() === 2 && !/\p{Extended_Pictographic}/u.test(await card.innerText()))
ok('…and the three tiles', /21°/.test(await p.locator('[data-testid=weather-temp]:visible').innerText()) && /10%/.test(await p.locator('[data-testid=weather-rain]:visible').innerText()) && /12/.test(await p.locator('[data-testid=weather-wind]:visible').innerText()))
const fits = await card.evaluate(c => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('*')].every(e => { const q = e.getBoundingClientRect(); return q.width === 0 || (q.left >= r.left - 0.5 && q.right <= r.right + 0.5) }) && document.documentElement.scrollWidth <= innerWidth })
ok('…everything (Full forecast too) sits inside the card on a small phone', fits)
ok('…Full forecast opens MetService in a new tab', (await p.locator('[data-testid=weather-link]:visible').getAttribute('href')) === 'https://www.metservice.com/towns-cities/locations/auckland' && (await p.locator('[data-testid=weather-link]:visible').getAttribute('target')) === '_blank')
const order = await p.evaluate(() => { const t = document.querySelector('[data-testid=next-game]'), w = [...document.querySelectorAll('[data-testid=game-weather]')].find(e => e.offsetParent); return !!(t && w && t.getBoundingClientRect().bottom <= w.getBoundingClientRect().top) })
ok('…sitting under the next-game ticket', order)

wetDay = 1
const s2 = await open(b, who, devices['iPhone SE']); const p2 = s2.page
await visit(p2, '/home')
await p2.locator('[data-testid=game-weather]:visible').waitFor({ timeout: 10000 }).catch(() => {})
ok('Rain coming in turns the line orange', (await p2.locator('[data-testid=game-weather]:visible').getAttribute('data-tone')) === 'warn')
ok('…and the rain tile shows the wettest hour of the game', /80%/.test(await p2.locator('[data-testid=weather-rain]:visible').innerText()) && /Likely/.test(await p2.locator('[data-testid=weather-rain]:visible').innerText()))
ok('…and says it is during the game', (await p2.locator('[data-testid=weather-verdict]:visible').innerText().catch(() => '')) === 'Rain likely during your game')

// Rain that only starts after the game has nothing to do with this booking.
wetFrom = 20
const s3 = await open(b, who, devices['iPhone SE']); const p3 = s3.page
await visit(p3, '/home')
await p3.locator('[data-testid=game-weather]:visible').waitFor({ timeout: 10000 }).catch(() => {})
ok('Rain after the game ends: still great padel weather, 10%, no options to move it', (await p3.locator('[data-testid=weather-verdict]:visible').innerText().catch(() => '')) === 'Great padel weather' && /10%/.test(await p3.locator('[data-testid=weather-rain]:visible').innerText()) && await p3.locator('[data-testid=weather-rain-actions]:visible').count() === 0)

sql(`update courts set is_indoor = true where id = '${court}'`)
await visit(p, '/home')
await p.waitForTimeout(1500)
ok('Indoor court: no weather card', await p.locator('[data-testid=game-weather]').count() === 0)

wetDay = -1
sql(`update courts set is_indoor = false where id = '${court}'`)
const d = await open(b, who, { viewport: { width: 1280, height: 900 } })
await visit(d.page, '/home')
await d.page.locator('[data-testid=game-weather]:visible').waitFor({ timeout: 10000 }).catch(() => {})
ok('Computer: one weather card, under the scoreboard', await d.page.locator('[data-testid=game-weather]:visible').count() === 1 &&
  await d.page.evaluate(() => { const t = document.querySelector('[data-testid=next-game-desktop]'), w = [...document.querySelectorAll('[data-testid=game-weather]')].find(e => e.offsetParent); return !!(t && w && t.getBoundingClientRect().bottom <= w.getBoundingClientRect().top) }))

clean(); stub.close()
await done(b)
