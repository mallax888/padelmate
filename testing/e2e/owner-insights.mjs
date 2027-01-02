// The monthly owner report and pricing suggestions: what an owner sees from eight weeks of bookings, trying a price
// for four weeks (and the server charging it), keeping and stopping it, Not now, the report's numbers, the monthly
// job, and that front desk and players can't get in.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from price_tests where venue_slug = '${CLUB}'; delete from suggestion_snoozes where venue_slug = '${CLUB}'; delete from monthly_report_log where venue_slug = '${CLUB}'; delete from bookings where notes in ('insights-seed', 'insights-price'); delete from notifications where type = 'monthly_report'`)
clean()
// Eight weeks up to today (the club's date, so a Saturday run counts today's morning too): Saturday mornings full on every court, weekday early mornings and evenings busy on all but the last court,
// weekday middays empty.
const users = `(array['${PEOPLE.alice.id}','${PEOPLE.ben.id}','${PEOPLE.cara.id}']::uuid[])`
const last = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name desc limit 1`)
sql(`set session_replication_role = replica;
insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
select ${users}[1 + (h % 3)], c.id, d::date, make_time(h, 0, 0), make_time(h + 1, 0, 0), 60, 'confirmed', 80, 'card', 'insights-seed'
from generate_series((now() at time zone 'Pacific/Auckland')::date - 56, (now() at time zone 'Pacific/Auckland')::date, interval '1 day') d, courts c, generate_series(8, 11) h
where c.venue_slug = '${CLUB}' and c.is_active and extract(dow from d) = 6 on conflict do nothing;
insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
select ${users}[1 + (h % 3)], c.id, d::date, make_time(h, 0, 0), make_time(h + 1, 0, 0), 60, 'confirmed', 70, 'card', 'insights-seed'
from generate_series((now() at time zone 'Pacific/Auckland')::date - 56, (now() at time zone 'Pacific/Auckland')::date, interval '1 day') d, courts c, unnest(array[7, 8, 17, 18, 19, 20]) h
where c.venue_slug = '${CLUB}' and c.is_active and c.id <> '${last}' and extract(dow from d) between 1 and 5 on conflict do nothing;`)

const b = await chromium.launch()
const o = await open(b, 'owner'); const p = o.page
await visit(p, `/admin/suggestions?venue=${CLUB}`)
ok('Owner: Suggestions opens', await p.locator('[data-testid=suggestions]').count() === 1)
const quietTitle = (await p.locator('[data-testid=suggestion-quiet]').textContent().catch(() => '')) ?? ''
ok('Quiet weekday time: a lower price, with Now and Likely', /Weekdays \d+ (am|pm) – \d+ (am|pm): \$\d+ → \$\d+/.test(quietTitle) && /Now\$[\d,.]+\/mo.*Likely\$[\d,.]+\/mo/.test(quietTitle), quietTitle.slice(0, 160))
const fullTitle = (await p.locator('[data-testid=suggestion-full]').textContent().catch(() => '')) ?? ''
ok('Always full: Saturday mornings a little dearer', /Saturdays 8 am – 12 pm: \$\d+ → \$\d+/.test(fullTitle) && /100% full/.test(fullTitle), fullTitle.slice(0, 160))
ok('The court that earns least: a cheaper price', await p.locator('[data-testid=suggestion-court]').count() === 1)
ok('One card says Biggest gain', await p.locator('text=Biggest gain').count() === 1)

// Try the quiet-time price for four weeks.
await p.click('[data-testid=suggestion-try-quiet]')
await p.waitForSelector('[data-testid=test-confirm]')
await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(2500)
const test = sql(`select change_per_hour || '|' || to_char(start_time, 'HH24:MI') || '|' || to_char(end_time, 'HH24:MI') || '|' || (ends_on - starts_on) || '|' || status from price_tests where venue_slug = '${CLUB}'`)
const [change] = test.split('|')
ok('Try it: a four-week test starts for the quiet weekday hours', /^-\d+\|\d\d:00\|\d\d:00\|27\|trying$/.test(test), test)
const testStart = test.split('|')[1], testEnd = `${String(Number(testStart.slice(0, 2)) + 1).padStart(2, '0')}:00`
ok('Trying now shows it, week 1 of 4', (await p.locator('[data-testid=test-state]').first().textContent())?.trim().toLowerCase() === 'week 1 of 4')
ok('The quiet suggestion is gone while it is tried', await p.locator('[data-testid=suggestion-quiet]').count() === 0)

// The server charges the test price for a new booking in those hours.
const court1 = sql(`select id || '|' || price_per_hour from courts where venue_slug = '${CLUB}' and name = 'Court 1' limit 1`).split('|')
const day = sql(`select d::date from generate_series(current_date + 1, current_date + 7, interval '1 day') d where extract(dow from d) between 1 and 5 order by d limit 1`)
const bid = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${PEOPLE.alice.id}', '${court1[0]}', '${day}', '${testStart}', '${testEnd}', 60, 'pending', ${court1[1]}, 'card', 'insights-price') returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const a = await open(b, 'alice')
await visit(a.page, '/mybookings')
const res = await a.page.evaluate(async body => { const r = await fetch('/api/create-checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.status }, { bookingId: bid, courtName: 'Court 1', date: day, time: testStart })
const charged = Number(sql(`select price_nzd from bookings where id = '${bid}'`))
const expected = Math.max(Math.round(Number(court1[1]) / 2), Number(court1[1]) + Number(change))
ok('The server charges the test price for those hours', charged === expected, `status ${res}, charged ${charged}, expected ${expected}`)
await visit(a.page, '/admin/suggestions'); await a.page.waitForURL(u => !u.pathname.startsWith('/admin/suggestions'), { timeout: 5000 }).catch(() => {})
ok('A player is sent away from Suggestions', !a.page.url().includes('/admin/suggestions'))
await visit(a.page, '/admin/report'); await a.page.waitForURL(u => !u.pathname.startsWith('/admin/report'), { timeout: 5000 }).catch(() => {})
ok('A player is sent away from the report', !a.page.url().includes('/admin/report'))

// Keep it, then stop it.
await p.click('[data-testid=test-keep]'); await p.waitForTimeout(2000)
ok('Keep it: the price stays for good', sql(`select status || '|' || coalesce(ends_on::text, 'none') from price_tests where venue_slug = '${CLUB}'`) === 'kept|none' && (await p.locator('[data-testid=test-state]').first().textContent())?.trim().toLowerCase() === 'kept')
await p.click('[data-testid=test-stop]'); await p.waitForTimeout(2000)
ok('Stop: prices go back from today', sql(`select status || '|' || (ends_on < (now() at time zone 'Pacific/Auckland')::date) from price_tests where venue_slug = '${CLUB}'`) === 'stopped|true' && await p.locator('[data-testid=test-row]').count() === 0)

// Not now hides a suggestion for 30 days.
await p.click('[data-testid=suggestion-snooze-court]'); await p.waitForTimeout(2000)
ok('Not now hides it for 30 days', await p.locator('[data-testid=suggestion-court]').count() === 0 && sql(`select until - (now() at time zone 'Pacific/Auckland')::date from suggestion_snoozes where venue_slug = '${CLUB}' and key like 'court:%'`) === '30')

// The monthly report.
await visit(p, `/admin/report?venue=${CLUB}`)
const month = sql(`select to_char(date_trunc('month', now() at time zone 'Pacific/Auckland') - interval '1 month', 'YYYY-MM')`)
const takings = Number(sql(`select coalesce(round(sum(price_nzd), 2), 0) from bookings b join courts c on c.id = b.court_id where c.venue_slug = '${CLUB}' and b.status in ('confirmed', 'completed') and to_char(b.date, 'YYYY-MM') = '${month}'`))
const shown = (await p.textContent('[data-testid=report-takings]'))?.trim()
ok('Report: last month\'s takings', shown === `$${takings.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, `${shown} vs ${takings}`)
await p.click('[data-testid=report-months-change]'); await p.waitForSelector('[data-testid=report-months]')
ok('Report: six months to pick from, last month picked', await p.locator('[data-testid=report-months] a').count() === 6 && await p.locator(`[data-testid=report-month-${month}][aria-current=true]`).count() === 1)
const courtsN = Number(sql(`select count(*) from courts where venue_slug = '${CLUB}' and is_active`))
ok('Report: a bar for every court, the quiet one picked out', await p.locator('[data-testid=report-court]').count() === courtsN && /earned \d+% less than the others/.test((await p.textContent('[data-testid=report-courts]')) ?? ''))
ok('Report: when people play, mornings to evenings, Monday to Sunday', await p.locator('[data-testid=heat-cell]').count() === 21 && /Busiest: weekday evenings, \d+% full\. Quietest: /.test((await p.textContent('[data-testid=report-heat]')) ?? ''))
{ const c = (await p.locator('[data-testid=heat-cell]').evaluateAll(e => e.map(x => [x.dataset.pct, getComputedStyle(x).backgroundColor]))).filter(x => x[0] !== '').map(x => [+x[0], x[1]]).sort((a, b) => b[0] - a[0])
  ok('…the busiest is the deepest blue, as on Numbers and Busy times', c[0][0] > 0 && c[0][1] === 'rgb(29, 95, 224)' && c.every(x => x[0] === c[0][0] || x[0] > 0 || x[1] !== c[0][1]), JSON.stringify(c.slice(0, 4)))
  const blueOf = async scheme => { await p.emulateMedia({ colorScheme: scheme }); await p.waitForTimeout(400); return (await p.locator('[data-testid=heat-cell]').evaluateAll(e => e.filter(x => +x.dataset.pct > 0).map(x => getComputedStyle(x).backgroundColor))).join() }
  const inLight = await blueOf('light'), inDark = await blueOf('dark'); await p.emulateMedia({ colorScheme: 'light' })
  ok('…and every blue is the same in light and dark mode', inLight.length > 0 && inLight === inDark)
}
ok('Report: ideas for the month ahead, and a way to Suggestions', await p.locator('[data-testid=report-ideas]').count() === 1 && await p.locator('[data-testid=report-to-suggestions]').getAttribute('href') === `/admin/suggestions?venue=${CLUB}`)
ok('Owner menu: Suggestions; Money links to the Monthly report', await p.locator('[data-testid=owner-main] a[href="/admin/suggestions"]').count() === 1 && await p.evaluate(async () => (await (await fetch('/admin/money')).text()).includes('/admin/report?')))

// The monthly job: sends once on the 1st (club time), never twice.
const at = sql(`select to_char(date_trunc('month', now() at time zone 'Pacific/Auckland') + interval '9 hours' - interval '13 hours', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)
const runJob = () => p.evaluate(async at => { const r = await fetch(`/api/cron/monthly-report?venue=auckland-takapuna&at=${at}`, { headers: { Authorization: 'Bearer cron_test_padelmate' } }); return r.json() }, at)
// The report goes to a club's own owners (the platform admin gets none), so the owner covers New Zealand for this.
sql(`update profiles set managed_country = 'New Zealand' where id = '${PEOPLE.owner.id}'`)
const first = await runJob(), second = await runJob()
sql(`update profiles set managed_country = null where id = '${PEOPLE.owner.id}'`)
ok('Monthly job: sends the report to the owner once', first.sent?.length === 1 && first.sent[0].month === month && second.sent?.length === 0, JSON.stringify(first) + JSON.stringify(second))
ok('Monthly job: the owner gets it in the bell', Number(sql(`select count(*) from notifications where type = 'monthly_report' and user_id = '${PEOPLE.owner.id}'`)) === 1)
const noKey = await p.evaluate(async () => (await fetch('/api/cron/monthly-report')).status)
ok('Monthly job: refuses without the secret', noKey === 401)

// Front desk: the manager's Ideas (starter ideas only), never the price ideas, the report or the routes.
const d = await open(b, 'desk')
await visit(d.page, '/admin/suggestions')
ok('Front desk gets the manager Ideas: no price ideas, tests or takings', d.page.url().includes('/admin/suggestions') && await d.page.locator('[data-testid=manager-ideas]').count() === 1 && await d.page.locator('[data-testid=suggestions], [data-testid=tests], [data-testid^=suggestion-]').count() === 0)
// Sent away a moment after the page answers, so wait for it; and whatever the timing, no part of the report is ever sent.
d.bodies.length = 0
await visit(d.page, '/admin/report'); await d.page.waitForURL(u => u.pathname === '/admin/today', { timeout: 8000 }).catch(() => {}); await d.page.waitForLoadState('networkidle')
ok('Front desk is sent away from the report', d.page.url().includes('/admin/today'))
const reportBits = o.bodies.filter(x => /\/admin\/report/.test(x.u)).some(x => /report-takings/.test(x.t)), deskBits = d.bodies.some(x => /report-takings/.test(x.t))
ok('…and none of the report is sent to them (it is to the owner)', reportBits && !deskBits, `owner ${reportBits}, desk ${deskBits}`)
const deskTry = await d.page.evaluate(async () => (await fetch('/api/admin/price-tests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: 'auckland-takapuna', key: 'x' }) })).status)
ok('Front desk cannot start a price test', deskTry === 403)
ok('Front desk menu: Ideas (to suggest), never the report', await d.page.locator('a[href="/admin/suggestions"]').count() > 0 && await d.page.locator('a[href="/admin/report"]').count() === 0)

ok('No page errors', o.errors.length === 0 && a.errors.length === 0 && d.errors.length === 0, [...o.errors, ...a.errors, ...d.errors].join(' | '))
clean()
await done(b)
