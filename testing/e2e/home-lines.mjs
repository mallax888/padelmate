// Home on a computer: the bottom row is one row (every column starts and ends on the same line), and the words match the facts.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const A = PEOPLE.alice.id, R = 'set session_replication_role = replica;', C = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`, NOTE = 'home-lines'
const wipe = () => sql(`${R} delete from bookings where notes = '${NOTE}'`)
const was = sql(`select membership_tier from profiles where id = '${A}'`), hidden = sql(`select string_agg(id::text, ',') from bookings where user_id = '${A}' and status = 'confirmed'`), games = sql(`select string_agg(id::text, ',') from open_matches where status in ('open', 'full')`)
const ids = x => x.split(',').filter(Boolean).map(i => `'${i}'`).join(',') || 'null'
const court = sql(`select id from courts where venue_slug = '${C}' and is_active order by name limit 1`)
const indoor = sql(`select is_indoor from courts where id = '${court}'`) === 't'
const game = (day, time, x = {}) => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, discount_applied, regular_id, notes) values ('${A}', '${court}', ${T} + ${day}, '${time}', time '${time}' + interval '90 minutes', 90, 'confirmed', 90, 'card', 'pi_h', ${x.off ?? 0}, ${x.weekly ? `'${A}'` : 'null'}, '${NOTE}')`)
const b = await chromium.launch(), pic = async (p, n, full = false) => { if (process.env.PICS) { await p.waitForTimeout(600); console.log(`PIC|${n}|` + (await p.screenshot({ fullPage: full })).toString('base64')) } }
wipe()
try {
  sql(`${R} update bookings set status = 'cancelled' where id in (${ids(hidden)}); update open_matches set status = 'cancelled' where id in (${ids(games)}); update profiles set membership_tier = 'casual' where id = '${A}'`)
  sql(`update courts set is_indoor = false where id = '${court}'`)
  // Two past games at 10:00 (their usual, cheaper as a member then), the same slot weekly in 3 days, and four more games.
  game(-11, '10:00', { off: 0.2 }); game(-18, '10:00', { off: 0.2 }); game(3, '10:00', { weekly: true }); game(3, '12:00'); game(5, '13:30', { weekly: true }); game(6, '11:30'); game(7, '11:30')
  const s = await open(b, 'alice', { viewport: { width: 1440, height: 950 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }), p = s.page
  await p.route('**/api/weather*', r => r.fulfill({ json: { state: 'ok', at: 0, link: { href: '#', label: 'MetService' }, hours: [{ time: '10:00', temp: 24, rain: 28, code: 53, wind: 13, day: true }] } }))
  const box = q => p.locator(q).first().evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)] })
  const level = async name => {
    const [list, week, digits, last] = [await p.locator('[data-testid=coming-up] > div > div').first().evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)] }), await box('[data-testid=week-panel]'), await box('[data-testid=score-digits] > div'), await p.locator('[data-testid=saved-card], [data-testid=score-digits] > div').last().evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)] })]
    ok(`${name}: the three columns start on one line`, Math.max(list[0], week[0], digits[0]) - Math.min(list[0], week[0], digits[0]) <= 1, JSON.stringify([list, week, digits])); ok(`${name}: …and end on one line`, Math.max(list[1], week[1], last[1]) - Math.min(list[1], week[1], last[1]) <= 1, JSON.stringify([list, week, last]))
  }
  await visit(p, '/home'); await p.locator('[data-testid=weather-verdict]:visible').first().waitFor({ timeout: 10000 }); await pic(p, 'home-pc', true); await level('With a saving')
  ok('A weekly game has that slot: the button is just Book a court', /^Book a court/i.test((await p.locator('[data-testid=book-court]:visible').first().innerText()).trim()), await p.locator('[data-testid=book-court]:visible').first().innerText())
  const v = await p.locator('[data-testid=weather-verdict]:visible').innerText(); ok('Drizzle is never “great padel weather”', /shower/.test(v) && /Possible/.test(await p.locator('[data-testid=weather-rain]:visible').innerText()), v)
  ok('…and its arrow is as bright as its words', await p.locator('[data-testid=weather-link]:visible').evaluate(e => new Set([...e.children].map(c => getComputedStyle(c).color)).size === 1))
  const sv = await p.locator('[data-testid=saved-card]').innerText(); ok('No plan now: it says “as a member”, not “your plan discount”', /You saved .* as a member/.test(sv) && !/plan discount/.test(sv), sv)
  const d = await p.locator('[data-testid=score-digits]').innerText(); const streak = Number(sql(`select extract(isodow from ${T})`)) >= 5 // from a Friday, 11 days ago is last week, so it is a real two-week streak
  ok(streak ? 'Played the last two weeks: a 2 week streak' : 'No streak: games coming up instead of a big 0', streak ? /2\s+week streak/i.test(d) : /7|5/.test(d) && /coming up/i.test(d) && !/streak/i.test(d), d.replace(/\s+/g, ' '))
  sql(`update profiles set membership_tier = 'club' where id = '${A}'`); await visit(p, '/home'); ok('A member: “your plan discount”', /You.ve saved .*last 30 days/s.test(await p.locator('[data-testid=saved-card]').innerText()))
  sql(`${R} update bookings set discount_applied = 0 where notes = '${NOTE}'`); await visit(p, '/home'); ok('Nothing saved: no card', await p.locator('[data-testid=saved-card]').count() === 0); await level('Without one')
  sql(`${R} update bookings set regular_id = null where notes = '${NOTE}'`); await visit(p, '/home'); const u = await p.locator('[data-testid=book-court]:visible').first().innerText()
  ok('Booked once, not weekly: it offers the next free week, with its date', /your usual/i.test(u) && /\d+ [A-Z]{3}/i.test(u.replace(/10:00/, '')), u)
  sql(`${R} update bookings set discount_applied = 0.2 where notes = '${NOTE}'`)
  for (const [n, w, h] of [['tablet', 1100, 900], ['phone', 375, 667]]) { await p.setViewportSize({ width: w, height: h }); await visit(p, '/home'); ok(`${n}: nothing runs off the side`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await pic(p, `home-${n}`, true) }
  ok('No page errors', s.errors.length === 0, s.errors.join(' | '))
} finally { wipe(); sql(`update courts set is_indoor = ${indoor} where id = '${court}'`); sql(`${R} update bookings set status = 'confirmed' where id in (${ids(hidden)}); update open_matches set status = 'open' where id in (${ids(games)}); update profiles set membership_tier = '${was}' where id = '${A}'`) }
await done(b)
