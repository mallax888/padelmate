// A busy club: over 1,000 bookings in the last 90 days, which is more than the database hands back at once. The newest
// ones, sorted last, used to be the ones that went missing: tomorrow's games on the Board, this month's takings.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const CLUB = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`
const ID = PEOPLE.ben.id
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const clean = () => sql(`set session_replication_role = replica; delete from bookings where notes = 'big-club'`)
const b = await chromium.launch()
try {
  clean()
  sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    select '${PEOPLE.ben.id}', c.id, ${T} + d, make_time(h, 0, 0), make_time(h + 1, 0, 0), 60, 'confirmed', 50, 'card', 'big-club' from generate_series(-60, 1) d, generate_series(8, 13) h, (select id from courts where venue_slug = '${CLUB}' and is_active) c
    where not exists (select 1 from bookings x where x.court_id = c.id and x.date = ${T} + d and x.status <> 'cancelled' and x.start_time < make_time(h + 1, 0, 0) and x.end_time > make_time(h, 0, 0))`)
  const total = Number(sql(`select count(*) from bookings where notes = 'big-club'`)); ok(`${total} bookings made`, total > 1200)
  const count = w => Number(sql(`select count(*) from bookings b join courts c on c.id = b.court_id where c.venue_slug = '${CLUB}' and ${w}`))
  const d = await open(b, 'desk', { viewport: { width: 1280, height: 900 } }), p = d.page
  await visit(p, `/admin?tab=board&venue=${CLUB}`); await p.click('[data-testid=board-next]'); await p.waitForTimeout(600)
  const tomorrow = Number(((await p.locator('[data-testid=day-count]').textContent()).match(/(\d+) games?/) ?? [])[1] ?? -1), real = count(`b.date = ${T} + 1 and b.status not in ('cancelled', 'blocked')`)
  ok("Board: every one of tomorrow's games is there", tomorrow === real && real >= 20, `${tomorrow} of ${real}`)
  const o = await open(b, 'owner', { viewport: { width: 1280, height: 900 } })
  await visit(o.page, `/admin?tab=reports&venue=${CLUB}`)
  const shown = Number(((await o.page.innerText('[data-testid=report-kpi-bookings]')).match(/Bookings\s+([\d,]+)/) ?? [])[1]?.replace(/,/g, '') ?? -1), was = count(`b.date between ${T} - 29 and ${T} and b.status in ('confirmed','completed')`)
  ok('Takings: every booking in the last 30 days counts', shown === was, `${shown} of ${was}`)
  // The club's own player list counts every game too.
  const games = await o.page.evaluate(async v => (await (await fetch(`/players?venue=${v}`)).text()), CLUB).then(h => Number((h.match(new RegExp(`${ID}[^{}]*?"(?:games|bookings|played|total)[A-Za-z]*\\\\?":(\\d+)`)) ?? [])[1] ?? -1))
  const done0 = count(`b.user_id = '${ID}' and b.status in ('confirmed','completed') and b.date < ${T}`), done1 = count(`b.user_id = '${ID}' and b.status in ('confirmed','completed') and b.date <= ${T}`) // today's count once they finish
  ok("Players: every one of a player's finished games counts", games >= done0 && games <= done1 && done0 > 1000, `${games}, expected ${done0} to ${done1}`)
  ok('No page errors', d.errors.length === 0 && o.errors.length === 0, [...d.errors, ...o.errors].join(' | '))
} finally { clean() }
await done(b)
