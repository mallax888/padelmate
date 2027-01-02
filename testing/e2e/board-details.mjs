// The Board on a computer: opening a booking's details never moves what's under the board, however many people are in it,
// and the panel keeps one width, stays inside the board's height, and always shows its buttons.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const day = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const court = n => sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name limit 1 offset ${n}`)
const game = (c, hour, paid) => sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  values ('${PEOPLE.alice.id}', '${court(c)}', '${day}', make_time(${hour}, 0, 0), make_time(${hour + 1}, 30, 0), 90, 'confirmed', 78.75, 'card', 'details-test') returning id`)
sql(`set session_replication_role = replica; delete from booking_splits where booking_id in (select id from bookings where notes = 'details-test'); delete from bookings where notes = 'details-test'; drop table if exists _bd_away; create table _bd_away as select id, status from bookings where date = '${day}' and court_id in ('${court(0)}', '${court(1)}'); update bookings set status = 'cancelled' where id in (select id from _bd_away)`) // put back at the end
const one = game(0, 9), four = game(1, 13)
sql(`set session_replication_role = replica; insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${four}', '${PEOPLE.alice.id}', null, 19.68, 'pending'), ('${four}', '${PEOPLE.alice.id}', null, 19.68, 'pending'), ('${four}', '${PEOPLE.alice.id}', '${PEOPLE.ben.id}', 19.68, 'paid')`)
const b = await chromium.launch()
for (const view of ['Week', 'Day', 'Month']) {
  const { page: p, errors, ctx } = await open(b, 'desk', { viewport: { width: 1380, height: 950 }, colorScheme: 'dark', deviceScaleFactor: process.env.SHOT ? 2 : 1 })
  await visit(p, '/admin?tab=board'); await p.getByRole('button', { name: view.toLowerCase(), exact: true }).first().click(); await p.waitForTimeout(700)
  const below = () => p.evaluate(() => { const row = document.querySelector('[data-testid=board-row]'); let n = row, y = null; while (n && y === null) { let s = n.nextElementSibling; while (s && !s.getBoundingClientRect().height) s = s.nextElementSibling; if (s) y = s.getBoundingClientRect().top + window.scrollY; n = n.parentElement } return Math.round(y ?? -1) })
  const start = await below(), seen = {}
  const title = () => p.locator('[data-testid=details-side] h2').innerText()
  for (const [name, id] of [['one', one], ['four', four]]) {
    await p.locator(`[data-booking="${id}"]:visible`).first().click(); await p.locator('[data-testid=details-side] [data-testid=roster-swap], [data-testid=details-side] [data-testid=roster-list] img, [data-testid=details-side] [data-testid=roster-list] b, [data-testid=details-side] [data-testid=roster-cancel]').first().waitFor(); await p.waitForTimeout(900)
    const m = await p.evaluate(() => { const q = s => document.querySelector('[data-testid=details-side] ' + s).getBoundingClientRect(), d = q('[data-testid=booking-details]'), c = q('[data-testid=roster-cancel]'); const l = document.querySelector('[data-testid=details-side] [data-testid=roster-list]'); return { w: d.width, h: Math.round(d.height), inside: (() => { let n = [...document.querySelectorAll('[data-testid=board-key]')].find(k => k.getBoundingClientRect().height).previousElementSibling; while (!n.getBoundingClientRect().height) n = n.previousElementSibling; return d.bottom <= n.getBoundingClientRect().bottom + 1 })(), button: c.bottom <= d.bottom && c.height > 40, scrolls: l.scrollHeight - l.clientHeight } })
    ok(`${view}: clicking a booking opens that booking on the right (${name})`, (await title()).includes(name === 'one' ? 'Court 1' : 'Court 2') && !(await p.getByText('1 booking', { exact: true }).count()), await title())
    seen[name] = { ...m, y: await below() }
    if (process.env.SHOT) console.log(`PIC|board-${view}-${name}.png|${(await p.screenshot({ fullPage: view === 'Day' })).toString('base64')}`)
  }
  console.log('SIZES', view, start, JSON.stringify(seen))
  ok(`${view}: what's under the board stays put with nothing, one person or four people open`, seen.one.y === seen.four.y && Math.abs(start - seen.one.y) <= 1, `${start} ${seen.one.y} ${seen.four.y}`)
  ok(`${view}: the details are the same width and never hang below the calendar`, seen.one.w === 272 && seen.four.w === 272 && seen.one.inside && seen.four.inside)
  ok(`${view}: its buttons always show`, seen.one.button && seen.four.button)
  await p.locator('[data-testid=details-side] [data-testid=roster-swap]').first().click(); await p.waitForTimeout(300)
  ok(`${view}: swapping someone doesn't move anything either`, await below() === seen.four.y, `${await below()} / ${seen.four.y}`)
  if (view === 'Month') {
    await p.locator('.bd-mcell', { has: p.locator(`[data-booking="${one}"]`) }).click({ position: { x: 90, y: 8 } }); const rows = p.locator('[data-testid=day-list-booking]'); await rows.first().waitFor()
    await rows.filter({ hasText: 'Court 1' }).click(); await p.waitForTimeout(500)
    ok('Month: a booking picked from the day\'s list opens on the right, and the list closes', /Court 1/.test(await title()) && await rows.count() === 0, await title())
  }
  ok(`${view}: no page errors`, errors.length === 0, errors.join(' | ')); await ctx.close()
}
sql(`set session_replication_role = replica; delete from booking_splits where booking_id in (select id from bookings where notes = 'details-test'); delete from bookings where notes = 'details-test'; update bookings b set status = a.status from _bd_away a where a.id = b.id; drop table _bd_away`)
await done(b)
