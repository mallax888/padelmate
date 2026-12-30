// Run-through 2 fixes. Dates follow the club's own clock (New Zealand), even on a phone set to another time zone or
// when the server draws the page in UTC; with one club taking bookings, a player without a home club starts at "When?";
// the number on a player card says it's a member number.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const nz = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const dayNum = String(Number(nz.slice(8)))
const b = await chromium.launch()
let liveBefore = ''
const london = { viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/London' }

// A booking today (club time), late in the day so it hasn't started.
const court = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Court 4' limit 1`)
sql(`set session_replication_role = replica; delete from bookings where notes = 'club-clock';
  insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
  values ('${PEOPLE.cara.id}', '${court}', '${nz}', '23:00', '23:30', 30, 'confirmed', 35, 'card', 'club-clock', 'pi_club_clock')`)
try {
  const p = await open(b, 'alice', london)
  await visit(p.page, `/book?club=${CLUB}`)
  const first = (await p.page.locator('[data-testid=date-tile]').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
  ok("Booking: the first day is the club's today, on a phone set to London time", new RegExp(`\\b${dayNum}\\b`).test(first), `${first} vs ${nz}`)

  const o = await open(b, 'owner', london)
  await visit(o.page, `/admin?tab=board&venue=${CLUB}`); await o.page.waitForTimeout(800)
  const todays = Number(((await o.page.locator('[data-testid=day-count]').textContent()).match(/(\d+) games?/) ?? [])[1] ?? -1)
  const expect = Number(sql(`select count(*) from bookings b join courts c on c.id = b.court_id where c.venue_slug = '${CLUB}' and b.date = '${nz}' and b.status not in ('cancelled', 'blocked')`))
  ok("Board: opens on the club's today, with today's games", todays === expect && expect > 0, `${todays} vs ${expect}`)
  await visit(o.page, `/admin?tab=reports&venue=${CLUB}`); await o.page.waitForTimeout(800)
  const range = (await o.page.innerText('[data-testid=report-range]')).match(/to (\d+ \w+)/)?.[1] ?? ''
  const nzLong = new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', day: 'numeric', month: 'long' }).format(new Date())
  ok("Takings: the period runs to the club's today", range.replace(/\s+/g, ' ') === nzLong.replace(/\s+/g, ' '), `${range} vs ${nzLong}`)

  // A phone a whole day behind the club, whatever the hour: Close a court and Play still go by the club's day.
  const samoa = { viewport: { width: 1280, height: 900 }, timezoneId: 'Pacific/Pago_Pago' }, d = await open(b, 'desk', samoa), Q = t => `[data-testid=${t}]`
  await visit(d.page, `/admin?tab=board&venue=${CLUB}`); await d.page.locator(Q('block-a-court')).first().click(); await d.page.locator(Q('block-sheet')).waitFor()
  const day = d.page.locator(`${Q('block-sheet')} input[type=date]`), picked = async t => (await d.page.locator(Q(t)).getAttribute('aria-pressed')) === 'true', next = new Date(Date.parse(`${nz}T12:00:00Z`) + 86400000).toISOString().slice(0, 10)
  ok("Close a court: Today is the club's today, on a phone a day behind", await day.inputValue() === nz && await picked('block-today'), `${await day.inputValue()} vs ${nz}`)
  await d.page.click(Q('block-tomorrow')); ok('…and Tomorrow the day after', await day.inputValue() === next && await picked('block-tomorrow'), await day.inputValue())
  sql(`set session_replication_role = replica; insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, skill_min, skill_max, notes) select id, user_id, '${CLUB}', court_id, date, start_time, end_time, 0, 7, 'club-clock' from bookings where notes = 'club-clock'`)
  const g = await open(b, 'alice', samoa); await visit(g.page, '/find-a-game?tab=open'); const said = await g.page.locator('[data-testid=game-time]', { hasText: / today$/ }).first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  ok("Play: tonight's game at the club says Today", said, (await g.page.locator('main').innerText()).replace(/\n/g, ' ').slice(0, 300))

  // One club taking bookings, no home club: straight to "When?".
  // Only Takapuna taking bookings for this check (other tests switch more clubs on); put them back after.
  liveBefore = sql(`select string_agg(venue_slug, ',') from venue_settings where is_live and venue_slug <> '${CLUB}'`)
  if (liveBefore) sql(`update venue_settings set is_live = false where venue_slug in (${liveBefore.split(',').map(x => `'${x}'`).join(',')})`)
  sql(`update profiles set home_venue_slug = null where id = '${PEOPLE.ben.id}'`)
  const n = await open(b, 'ben', { viewport: { width: 390, height: 844 } })
  await visit(n.page, '/book')
  ok('One club taking bookings: a player with no home club starts at "When?"', await n.page.locator('[data-testid=date-tile]').count() > 0 && !/Choose a city/.test(await n.page.locator('main').innerText()))
  await visit(n.page, '/players')
  ok('Players list: each row says games or New player, and points are labelled', /(\d+ games?|New player)/.test(await n.page.locator('[data-testid=players-list]').innerText()) && /pts/.test(await n.page.locator('[data-testid=players-list]').innerText()))
  ok('No page errors', [p, o, n, d, g].every(x => x.errors.length === 0), [...p.errors, ...o.errors, ...n.errors, ...d.errors, ...g.errors].join(' | '))
} finally {
  sql(`update profiles set home_venue_slug = '${CLUB}' where id = '${PEOPLE.ben.id}'; delete from open_matches where notes = 'club-clock'; delete from bookings where notes = 'club-clock'`)
  if (liveBefore) sql(`update venue_settings set is_live = true where venue_slug in (${liveBefore.split(',').map(x => `'${x}'`).join(',')})`)
}
await done(b)
