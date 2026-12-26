// Every kind of notification, tapped in the bell, lands on the right page for that exact game or tournament, and
// that page actually opens (no "not found", no errors).
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const clean = () => sql(`delete from notifications where message like 'Landing%'; delete from bookings where notes = 'landing-test'; delete from tournaments where name = 'Landing Cup'`)
clean()
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and coalesce(is_indoor, false) = false order by name limit 1`) || sql(`select id from courts where venue_slug = 'auckland-takapuna' order by name limit 1`)
const uuid = s => s.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const book = (who, n, start) => uuid(sql(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, notes) values ('${PEOPLE[who].id}', '${court}', '${day(n)}', '${start}', '${String(Number(start.slice(0, 2)) + 1).padStart(2, '0')}:00', 60, 'confirmed', 120, 'landing-test') returning id`))
const BEN = book('ben', 12, '17:00'), OWN = book('alice', 15, '08:00')
sql(`insert into booking_splits (booking_id, user_id, invited_by, amount_nzd, status) values ('${BEN}', '${PEOPLE.alice.id}', '${PEOPLE.ben.id}', 30, 'pending')`)
const T = uuid(sql(`insert into tournaments (name, format, venue_slug, date, status) values ('Landing Cup', 'americano', 'auckland-takapuna', '${day(20)}', 'draft') returning id`))

const cases = [
  ['split_request', '/mybookings?open=owed', p => p.locator('[data-share-row][data-lit=yes]').count().then(n => n === 1)],
  [`split_reminder:/mybookings?open=${BEN}`, `/mybookings?open=${BEN}`, p => p.locator(`#share-${BEN}[data-lit=yes]`).count().then(n => n === 1)],
  [`share_cover_due:/mybookings?open=${OWN}`, `/mybookings?open=${OWN}`, p => p.locator(`#booking-${OWN} [data-testid=booking-close]`).count().then(n => n === 1)],
  [`booking_rescheduled:/mybookings?open=${OWN}`, `/mybookings?open=${OWN}`, p => p.locator(`#booking-${OWN} [data-testid=booking-close]`).count().then(n => n === 1)],
  [`booking_moved_indoors:/mybookings?open=${BEN}`, `/mybookings?open=${BEN}`, p => p.locator(`#share-${BEN}`).count().then(n => n === 1)],
  [`rain_alert:/rain/${OWN}`, `/rain/${OWN}`, null],
  [`tournament_ended:/tournaments/${T}`, `/tournaments/${T}`, p => p.getByText('Landing Cup').first().isVisible()],
  [`tournament_joined:/tournaments/${T}`, `/tournaments/${T}`, p => p.getByText('Landing Cup').first().isVisible()],
  [`chat:${BEN}`, `/chat/${BEN}`, null],
  ['refund', '/mybookings', null],
  ['regular_payment', '/mybookings', null],
  ['gift_card', '/gift', null],
  ['league_entry', '/leagues', null],
  ['club_announcement', '/home', null],
  ['result_confirm', '/home', null],
  ['open_play_alert', '/find-a-game', null],
  ['court_offer', '/book?offer=1', null],
]
sql(`insert into notifications (user_id, type, message) values ${cases.map(([t], i) => `('${PEOPLE.alice.id}', '${t}', 'Landing [${i}] ${t.split(':')[0]}')`).join(', ')}`)

const b = await chromium.launch()
const d = await open(b, 'alice'); const p = d.page
for (const [type, want, check] of cases) {
  const i = cases.findIndex(c => c[0] === type)
  await visit(p, '/home'); await p.waitForTimeout(400)
  await p.click('[data-testid=sidebar-bell] button'); await p.waitForTimeout(400)
  const row = p.locator('[data-testid=notif-row]', { hasText: `Landing [${i}]` }).first()
  if (!(await row.count())) { ok(`${type.split(':')[0]}: shows in the bell`, false); continue }
  const resp = p.waitForResponse(r => r.request().isNavigationRequest() || r.url().includes('_rsc'), { timeout: 8000 }).catch(() => null)
  await row.click(); await resp
  await p.waitForFunction(w => location.pathname + location.search === w, want, { timeout: 10000 }).catch(() => {})
  await p.waitForTimeout(1300)
  const at = new URL(p.url()); const landed = at.pathname + at.search
  const body = await p.locator('body').innerText()
  const fine = landed === want && !/couldn.t find|not found|404|something went wrong/i.test(body)
  const extra = check ? await check(p).catch(() => false) : true
  ok(`${type.split(':')[0]} → ${want}`, fine && extra, `landed ${landed}${extra ? '' : ' (but not on the right game)'}`)
}
ok('No page errors', d.errors.length === 0, d.errors.join(' | '))
clean()
await done(b)
