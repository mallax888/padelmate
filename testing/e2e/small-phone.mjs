// On a small iPhone (SE / 8 size, 375 x 647): the cover page shows all three panels, every booking time stays
// on one line, the weekly card's "weeks paid" line isn't squeezed by its buttons, and the open ticket's time is one line.
import { devices, chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const clean = () => sql(`delete from bookings where notes = 'small-phone'; delete from regulars where court_type = 'small-phone'`)
clean()
const A = PEOPLE.alice.id
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and name = 'Court 2' limit 1`)
const reg = pick(sql(`insert into regulars (user_id, venue_slug, court_type, start_time, duration_minutes, start_date, weeks) values ('${A}', 'auckland-takapuna', 'small-phone', '07:00', 90, current_date + 2, 4) returning id`))
for (const i of [0, 1, 2, 3]) sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, regular_id, pay_by, stripe_payment_id)
  values ('${A}', '${court}', current_date + 2 + ${i * 7}, '07:00', '08:30', 90, 'confirmed', 89, 'card', 'small-phone', '${reg}', (current_date + ${i * 7})::timestamp + interval '12 hours', ${i === 0 ? "'pi_small'" : 'null'})`)
sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, pay_by) values
  ('${A}', '${court}', current_date + 4, '07:00', '08:30', 90, 'confirmed', 89, 'card', 'small-phone', (current_date + 2)::timestamp + interval '12 hours')`)
const dev = { ...devices['iPhone 8'], viewport: { width: 375, height: 647 } }
const b = await chromium.launch()

const o = await open(b, 'owner', dev)
await o.page.goto('http://localhost:3000/start'); await o.page.waitForTimeout(800)
const bottoms = await o.page.evaluate(() => ({ h: innerHeight, b: [...document.querySelectorAll("[data-testid=cover] button")].slice(0, 3).map(e => e.getBoundingClientRect().bottom) }))
ok('Cover: Player, Manager and Owner all fit on the screen', bottoms.b.length === 3 && bottoms.b.every(y => y <= bottoms.h), JSON.stringify(bottoms))

const a = await open(b, 'alice', dev); const p = a.page
const v = await visit(p, '/mybookings'); await p.waitForTimeout(600)
const oneLine = sel => p.evaluate(s => [...document.querySelectorAll(s)].map(e => Math.round(e.getBoundingClientRect().height)), sel)
const rowTimes = await oneLine('[data-testid=booking-row] span.text-\\[19px\\]')
ok('Every booking time is on one line', rowTimes.length >= 3 && rowTimes.every(h => h < 34), JSON.stringify(rowTimes))
const chips = await p.locator('[data-testid=booking-chip]').allTextContents()
ok('Pay-by chips are short ("Due Sat"), not the full date', chips.some(c => /^Due /.test(c)) && !chips.some(c => /^Pay by/.test(c)), chips.join(' | '))
await p.locator('[data-testid=booking-row]').filter({ has: p.locator('[data-testid=booking-weekly]') }).first().click(); await p.locator('[data-testid=regular-week]').first().waitFor()
const tiles = await p.evaluate(() => [...document.querySelectorAll('[data-testid=regular-series]')].flatMap(c => [...c.querySelectorAll('[data-testid=regular-week]')].slice(0, 4)).map(t => ({ top: Math.round(t.getBoundingClientRect().top), over: [...t.children].some(x => x.scrollWidth > t.clientWidth) })))
ok('Weekly card: four weeks across, and every word fits its tile', tiles.length >= 4 && tiles[0].top === tiles[3].top && tiles.every(t => !t.over), JSON.stringify(tiles))
await p.locator('[data-testid=booking-row]').first().click(); await p.waitForTimeout(700)
const t = await p.evaluate(() => { const el = [...document.querySelectorAll('[data-testid=booking-ticket] div')].find(d => d.style.fontSize === '36px'); return el ? Math.round(el.getBoundingClientRect().height) : 0 })
ok('Open ticket: the time is on one line', t > 0 && t < 50, String(t))
ok('Nothing runs off the side', !v.wide)
ok('No page errors', a.errors.length + o.errors.length === 0, [...a.errors, ...o.errors].join(' | '))
clean()
await done(b)
