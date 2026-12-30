// "Keep it going": the day after the first of someone's four weekly games they're told once that the slot after them is
// open, and can add four more: same court, same friends, taken dates skipped, nothing charged, never twice.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', N = 'keep-going', R = 'set session_replication_role = replica;', T = `(now() at time zone 'Pacific/Auckland')::date`, { alice, ben } = PEOPLE
const idIn = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l)), day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`), Q = t => `[data-testid=${t}]`
const say = n => new Date(day(n) + 'T12:00:00Z').toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const wipe = () => sql(`${R} delete from booking_splits where booking_id in (select id from bookings where notes = '${N}' or regular_id in (select id from regulars where user_id = '${alice.id}')); delete from bookings where notes = '${N}' or regular_id in (select id from regulars where user_id = '${alice.id}'); delete from regulars where user_id = '${alice.id}'; delete from notifications where type like 'regular_keep%' or (type = 'split_request' and user_id = '${ben.id}'); delete from regular_settings where venue_slug = '${C}'`)
const [court, type] = sql(`select id, type from courts where venue_slug = '${C}' and is_active and name = 'Court 2' limit 1`).split('|')
const book = (who, n, o = {}) => idIn(sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes, regular_id, pay_by) values ('${who.id}', '${o.court ?? court}', ${T} + ${n}, '${o.at ?? '18:00'}', '${o.to ?? '19:00'}', 60, 'confirmed', 100, '${o.method ?? 'card'}', ${o.paid ? "'pi_keep'" : 'null'}, '${N}', ${o.run ? `'${o.run}'` : 'null'}, ${o.run ? `((${T} + ${n - 2} + time '18:00') at time zone 'Pacific/Auckland')` : 'null'}) returning id`))
const newRun = (from, weeks = 4) => idIn(sql(`insert into regulars (user_id, venue_slug, court_type, start_time, duration_minutes, start_date, weeks) values ('${alice.id}', '${C}', '${type}', '18:00', 60, ${T} + ${from}, ${weeks}) returning id`))
const call = (p, method, u, x) => p.evaluate(async ([m, a, c]) => { const r = await fetch(a, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [method, u, x])
const cron = async () => (await fetch(`${BASE}/api/cron/release-unpaid-bookings`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? 'cron_test_padelmate'}` } })).json()
const alerts = () => sql(`select type || '~' || message from notifications where user_id = '${alice.id}' and type like 'regular_keep%'`).split('\n').filter(Boolean)
const pic = async (p, n) => { if (process.env.PICS) { await p.waitForTimeout(700); console.log(`PIC|${n}|` + (await p.screenshot()).toString('base64')) } }
// The run's details are inside its next game: open the first row that has some.
const openRun = async p => { await p.locator(Q('booking-weekly')).first().waitFor(); if (await p.locator(Q('regular-series')).count() === 0) await p.locator(Q('booking-row')).filter({ has: p.locator(Q('booking-weekly')) }).first().click(); await p.locator(Q('regular-series')).first().waitFor() }
const b = await chromium.launch(); wipe()
try {
  const ph = await open(b, 'alice', { ...devices['iPhone SE'], viewport: { width: 375, height: process.env.PICS ? 1000 : 667 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }), p = ph.page
  // Starting today: too soon to add to.
  const soon = newRun(0); for (const n of [0, 7, 14, 21]) book(alice, n, { run: soon, paid: n === 0, at: '21:00', to: '22:00' }); sql(`update regulars set start_time = '21:00' where id = '${soon}'`)
  await cron(); await visit(p, '/mybookings'); await openRun(p)
  ok('On the day of the first game nothing is offered, and no alert goes out', await p.locator(Q('keep-going')).count() === 0 && alerts().length === 0)
  const early = await call(p, 'POST', '/api/regulars/keep', { id: soon }); ok('…and asking anyway is refused', early.s === 400, JSON.stringify(early.j))
  wipe()

  // The first game was yesterday. Ben shares every later week; the third new date is fully booked.
  const run = newRun(-1), weeks = [-1, 6, 13, 20].map(n => book(alice, n, { run, paid: n < 10 }))
  for (const w of weeks.slice(1)) sql(`${R} insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${w}', '${alice.id}', '${ben.id}', 50, 'pending')`)
  for (const c of sql(`select id from courts where venue_slug = '${C}' and is_active and type = '${type}'`).split('\n')) book(PEOPLE.cara, 41, { court: c, method: 'staff_block' })
  const r1 = await cron(), first = alerts(); await cron()
  ok('The day after, one alert goes out, and only one however often the job runs', first.length === 1 && alerts().length === 1, JSON.stringify([r1.regulars, first]))
  ok('…it says which day and time is now open to everyone, and how many can be added', first[0]?.includes(`6:00 pm on ${say(27)} is open to everyone from today. Tap to add 3 more games.`) && /Keep your \w+days\?/.test(first[0]), first[0])
  await visit(p, '/mybookings'); await openRun(p); await p.locator(Q('keep-going')).waitFor(); const card = await p.locator(Q('keep-going')).innerText()
  ok('My bookings: the card says when their last game is, and offers to keep it going', card.includes(`Your last game is ${say(20)}`) && /Keep it going/.test(card), card.replace(/\n/g, ' ')); await pic(p, '1-card.png')
  await visit(p, first[0].split('~')[0].split(':').slice(1).join(':')); await p.locator(`${Q('keep-week')}[data-free=yes]`).first().waitFor()
  const tiles = await p.locator(Q('keep-week')).allInnerTexts(), sheet = await p.locator(Q('keep-sheet')).innerText()
  ok('Tapping the alert opens the four dates, each with its price', tiles.length === 4 && [27, 34, 41, 48].every((n, k) => tiles[k].startsWith(say(n))) && [0, 1, 3].every(k => /\$\d+\.\d\d/.test(tiles[k])), tiles.join(' | ').replace(/\n/g, ' '))
  ok('…the one that’s gone says Taken, and that it’s skipped', /Taken/.test(tiles[2]) && sheet.includes(`${say(41)} is already booked, so we skip it.`))
  ok('…it says who shares them and that there’s nothing to pay now', /Split with \S+.*, like your other games/.test(sheet) && /Nothing to pay now/.test(sheet) && /Add 3 games/.test(sheet), sheet.replace(/\n/g, ' ')); await pic(p, '2-sheet.png')
  const fits = await p.locator(Q('keep-sheet')).evaluate(e => e.scrollWidth <= e.clientWidth + 1 && [...e.querySelectorAll('[data-testid=keep-week] div')].every(x => x.scrollWidth <= x.clientWidth + 1)); ok('…and it all fits an iPhone SE', fits)
  const other = await open(b, 'ben'); const notHis = await call(other.page, 'POST', '/api/regulars/keep', { id: run }), peek = await call(other.page, 'GET', `/api/regulars/keep?id=${run}`)
  ok('Nobody else can add to them, or look', notHis.s === 404 && peek.s === 404, `${notHis.s} ${peek.s}`)
  ok('Signed out: refused', (await fetch(`${BASE}/api/regulars/keep`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: run }) })).status === 401)

  await p.locator(`${Q('keep-sheet')} ${Q('sheet-action')}`).click(); await p.waitForFunction(() => document.querySelectorAll('[data-testid=regular-week]').length === 8, null, { timeout: 15000 }).catch(() => {})
  const words = (await p.locator(Q('week-status')).allInnerTexts()).join()
  ok('Added: the new dates are a second row on the same card, the taken one marked', words === 'Played,To play,To pay,Later,Later,Later,Taken,Later', words)
  const charged = await call(p, 'POST', '/api/regulars/pay-all', { regularId: run }); await visit(p, '/mybookings'); await openRun(p); await p.locator(Q('pay-all-due')).waitFor() // (opening the payment sets the made-up prices above to the club's own)
  const btn = async t => (await p.locator(Q(t)).first().innerText()).replace(/^.*\$/s, ''), next = sql(`select to_char(price_nzd / 2, 'FM990.00') from bookings where regular_id = '${run}' and stripe_payment_id is null order by date limit 1`), halves = sql(`select to_char(sum(price_nzd) / 2, 'FM990.00') from bookings where regular_id = '${run}' and stripe_payment_id is null`)
  const rowPrice = (await p.locator(Q('booking-row')).filter({ hasText: /Due|Pay share/ }).first().locator(Q('booking-status-col')).innerText()).match(/\$([\d.]+)/)?.[1]
  ok('…the Pay buttons say exactly what will be charged: their half, added up week by week', rowPrice === next && await btn('pay-all-due') === halves && String(charged.j.total).endsWith(halves), `${rowPrice} ${await btn('pay-all-due')} ${charged.j.total} ${next} ${halves}`)
  await p.waitForTimeout(600); await pic(p, '3-done.png')
  ok('…and the offer is gone until the new four start', await p.locator(Q('keep-going')).count() === 0)
  const made = sql(`select to_char(date, 'YYYY-MM-DD') || ' ' || court_id || ' ' || (stripe_payment_id is null) || ' ' || extract(epoch from ((date + start_time) at time zone 'Pacific/Auckland') - pay_by) / 3600 from bookings where regular_id = '${run}' and date > ${T} + 21 and status = 'confirmed' order by date`).split('\n')
  ok('…on the same court, unpaid, each held until 2 days before', made.length === 3 && [27, 34, 48].every((n, k) => made[k].startsWith(`${day(n)} ${court} true 48`)), made.join(' | '))
  ok('…Ben is asked for his half of each, and told once', sql(`select count(*) || ' ' || bool_and(s.amount_nzd * 2 = b.price_nzd) from booking_splits s join bookings b on b.id = s.booking_id where b.regular_id = '${run}' and b.date > ${T} + 21 and s.user_id = '${ben.id}' and s.status = 'pending'`) === '3 true' && sql(`select count(*) from notifications where user_id = '${ben.id}' and type = 'split_request' and message like '%3 more weekly games%'`) === '1')
  const again = await call(p, 'POST', '/api/regulars/keep', { id: run }); ok('…asking again adds nothing', again.s === 400 && sql(`select count(*) from bookings where regular_id = '${run}'`) === '7', JSON.stringify(again))
  await visit(p, `/mybookings?keep=${run}&from=${day(27)}`); ok('The old alert, tapped later, says they’re already added', await p.getByText('already added those games').waitFor({ timeout: 6000 }).then(() => true).catch(() => false))

  // The club puts its price up after they were booked.
  const booked = Number(sql(`select sum(price_nzd) from bookings where regular_id = '${run}' and stripe_payment_id is null and status = 'confirmed'`)), was = sql(`select price_per_hour || ' ' || coalesce(price_per_hour_peak, price_per_hour) from courts where id = '${court}'`).split(' ')
  sql(`update courts set price_per_hour = price_per_hour + 25, price_per_hour_peak = coalesce(price_per_hour_peak, price_per_hour) + 25 where id = '${court}'`)
  const dearer = await call(p, 'POST', '/api/regulars/pay-all', { regularId: run }), one = sql(`select id from bookings where regular_id = '${run}' and stripe_payment_id is null and status = 'confirmed' order by date limit 1`), single = await call(p, 'POST', '/api/create-checkout', { bookingId: one, courtName: 'Court', date: 'd', time: 't' })
  const now = Number(sql(`select sum(price_nzd) from bookings where regular_id = '${run}' and stripe_payment_id is null and status = 'confirmed'`))
  sql(`update courts set price_per_hour = ${was[0]}, price_per_hour_peak = ${was[1]} where id = '${court}'`)
  ok('The club puts its price up later: games already booked keep the price they were booked at, paid one by one or together', now === booked && single.s === 200 && String(dearer.j.total).endsWith((booked / 2).toFixed(2)), `${booked} then ${now}, ${dearer.j.total}`)

  // Two taps at the same moment.
  wipe(); const twice = newRun(-1); for (const n of [-1, 6, 13, 20]) book(alice, n, { run: twice, paid: true })
  const both = await p.evaluate(async id => Promise.all([1, 2].map(() => fetch('/api/regulars/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).then(r => r.status))), twice)
  ok('Two taps at once: one adds four, the other is told, nothing is booked twice', both.filter(s => s === 200).length === 1 && sql(`select count(*) || ' ' || count(distinct date) from bookings where regular_id = '${twice}'`) === '8 8' && sql(`select weeks from regulars where id = '${twice}'`) === '8', both.join())
  ok('…with nobody sharing, nobody is asked', sql(`select count(*) from booking_splits where booking_id in (select id from bookings where regular_id = '${twice}')`) === '0')

  // The second time round: the first four drop off the card, the dates carry on.
  wipe(); const long = newRun(-29, 8); for (const n of [-29, -22, -15, -8, -1, 6, 13, 20]) book(alice, n, { run: long, paid: true })
  const more = await call(p, 'POST', '/api/regulars/keep', { id: long }); ok('A second time: four more, and the card still shows two rows', more.s === 200 && more.j.booked.join() === [27, 34, 41, 48].map(day).join() && sql(`select weeks || ' ' || start_date from regulars where id = '${long}'`) === `8 ${day(-1)}`, JSON.stringify(more))

  // The club's own limits still count.
  wipe(); const capped = newRun(-1); for (const n of [-1, 6, 13, 20]) book(alice, n, { run: capped, paid: true })
  sql(`insert into regular_settings (venue_slug, enabled, peak_court_cap) values ('${C}', true, 0)`); const cap = await call(p, 'GET', `/api/regulars/keep?id=${capped}`)
  ok('A club that keeps its peak courts back: those dates say so, and can’t be added', cap.s === 200 && cap.j.weeks.some(w => w.reason === 'peak_cap') && cap.j.weeks.every(w => (w.reason === null) === (w.price !== null)), JSON.stringify(cap.j))
  sql(`update regular_settings set enabled = false where venue_slug = '${C}'`); const off = await call(p, 'POST', '/api/regulars/keep', { id: capped }); await visit(p, '/mybookings'); await openRun(p)
  ok('A club that has switched weekly games off: not offered, and refused', off.s === 403 && await p.locator(Q('keep-going')).count() === 0, String(off.s))

  // All four played, and it isn't too late for the slot after them: the offer stays, on a card of its own.
  sql(`delete from regular_settings where venue_slug = '${C}'`); wipe(); const ended = newRun(-22); for (const n of [-22, -15, -8, -1]) book(alice, n, { run: ended, paid: true })
  await visit(p, '/mybookings'); await p.locator(Q('keep-going')).waitFor({ timeout: 10000 }).catch(() => {}); const left = await p.locator(Q('regular-series')).innerText().catch(() => '')
  ok('All four played: they can still keep the slot', left.includes(`Your last game was ${say(-1)}.`) && !/Skip a week|Stop these/.test(left), left.replace(/\n/g, ' '))

  // Finished runs leave the page and don't use up the three a player can have.
  wipe(); for (const n of [-60, -50, -40]) newRun(n); const fresh = book(alice, 2, { paid: true }), eight = await call(p, 'POST', '/api/regulars', { firstBookingId: fresh, weeks: 8 }), four = await call(p, 'POST', '/api/regulars', { firstBookingId: fresh, weeks: 4 })
  ok('Weekly games are 4 at a time: 8 is refused, 4 is fine', eight.s === 400 && four.s === 200 && !!four.j.regularId, JSON.stringify([eight, four]))
  await visit(p, '/mybookings'); await openRun(p); ok('…and three finished runs neither show nor get in the way', await p.locator(Q('regular-series')).count() === 1 && await p.locator(Q('booking-weekly')).count() === 3)
  ok('No page errors', ph.errors.length === 0, ph.errors.join())
} finally { wipe() }
await done(b)
