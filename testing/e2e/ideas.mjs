// The five starter ideas on Ideas: what owners and managers see, a manager suggesting one, an owner trying each with
// its amounts, happy hour becoming a price test, keep/stop, the welcome drink tag on Today, last-minute alerts and
// weekly-game notes from the 15-minute job, and bring a friend from the shared link to both players' credit.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const FRIEND = 'ideas-friend@test.nz'
const clean = () => sql(`delete from club_ideas where venue_slug = '${CLUB}'; delete from idea_suggestions where venue_slug = '${CLUB}';
  delete from referrals where venue_slug = '${CLUB}'; delete from idea_nudges; delete from gift_cards where source = 'reward';
  delete from price_tests where venue_slug = '${CLUB}' and title like 'Happy hour%'; delete from bookings where notes = 'ideas-test';
  delete from notifications where type in ('idea_suggestion', 'weekly_offer', 'last_minute', 'referral_credit');
  delete from public.profiles where email = '${FRIEND}'; delete from auth.users where email = '${FRIEND}';
  update profiles set managed_venue_slug = null where id = '${PEOPLE.owner.id}'`)
clean()
// Manager notes go to the club's own owners (owners of every club, like this test account, are left out), so for
// this test the owner looks after just this club.
sql(`update profiles set managed_venue_slug = '${CLUB}' where id = '${PEOPLE.owner.id}'`)
const cron = () => fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json()).catch(() => ({}))
const today = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const court = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1`)
const court2 = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name desc limit 1`)

const b = await chromium.launch()

// A manager sees the five ideas with Suggest to owner, and nothing about money.
const d = await open(b, 'desk'); const dp = d.page
await visit(dp, `/admin/suggestions?venue=${CLUB}`)
ok('Manager: Ideas opens (starter ideas only)', await dp.locator('[data-testid=manager-ideas]').count() === 1 && await dp.locator('[data-testid=suggestions]').count() === 0)
ok('Manager: five ideas, each with Suggest to owner', await dp.locator('[data-testid^=idea-suggest-]').count() === 5)
ok('Manager: no price ideas or takings', !/From your bookings|Takings|\/mo/.test(await dp.locator('main').innerText()))
await dp.locator('[data-testid=idea-suggest-welcome]').click()
await dp.locator('[data-testid=idea-sent-welcome]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Manager: Suggest to owner turns into Sent', await dp.locator('[data-testid=idea-sent-welcome]').count() === 1)
ok('…saved once, and the owner gets a note', sql(`select count(*) from idea_suggestions where venue_slug = '${CLUB}' and kind = 'welcome' and status = 'waiting'`) === '1'
  && sql(`select count(*) from notifications where user_id = '${PEOPLE.owner.id}' and type = 'idea_suggestion'`) === '1')
const tryAsDesk = await dp.evaluate(async c => (await fetch('/api/admin/ideas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, kind: 'welcome' }) })).status, CLUB)
ok('Manager cannot switch an idea on', tryAsDesk === 403, String(tryAsDesk))

// The owner sees the five ideas, who suggested what, and tries each.
const o = await open(b, 'owner'); const p = o.page
await visit(p, `/admin/suggestions?venue=${CLUB}`)
ok('Owner: five starter ideas with Try it', await p.locator('[data-testid^=idea-try-]').count() === 5)
ok('Owner: sees the manager suggested the welcome drink', /suggested this/.test(await p.locator('[data-testid=idea-welcome]').innerText()))
const bad = await p.evaluate(async c => (await fetch('/api/admin/ideas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, kind: 'happy_hour', settings: { percent: 90 } }) })).status, CLUB)
ok('An amount not on the card is refused', bad === 400, String(bad))

const tryIt = async (kind, chips = []) => {
  await p.locator(`[data-testid=idea-try-${kind}]`).click()
  await p.locator('[data-testid=idea-confirm]').waitFor({ timeout: 5000 })
  for (const c of chips) await p.locator(`[data-testid=${c}]`).click()
  await p.locator('[data-testid=idea-confirm] [data-testid=sheet-action]').click()
  await p.locator('[data-testid=idea-confirm]').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  await p.waitForTimeout(600)
}
await tryIt('happy_hour', ['idea-percent-10', 'idea-start-09'])
const hh = sql(`select change_per_hour || '|' || start_time || '|' || end_time || '|' || array_to_string(days, ',') from price_tests where venue_slug = '${CLUB}' and title like 'Happy hour%' and status = 'trying'`)
const base = Number(sql(`select min(price_per_hour) from courts where venue_slug = '${CLUB}' and is_active`))
ok('Happy hour: a weekday price test, 10% off from 9 to 11 am', hh === `${-Math.max(1, Math.round(base * 0.1))}|09:00:00|11:00:00|1,2,3,4,5`, hh)
ok('…shows with the price tests, not twice', await p.locator('[data-testid=idea-running-happy_hour]').count() === 0 && /Happy hour/.test(await p.locator('[data-testid=tests]').innerText().catch(() => '')))
ok('…and its card leaves Start here', await p.locator('[data-testid=idea-try-happy_hour]').count() === 0)
await tryIt('welcome'); await tryIt('last_minute', ['idea-percent-20']); await tryIt('bring_friend', ['idea-credit-5']); await tryIt('weekly')
await p.locator('[data-testid=idea-running-weekly]').waitFor({ timeout: 8000 }).catch(() => {})
const runningTxt = await p.locator('[data-testid=ideas-running]').innerText().catch(() => '')
ok('Owner: the other four are in Trying now, week 1 of 4', await p.locator('[data-testid^=idea-running-]').count() === 4 && /week 1 of 4/i.test(runningTxt), `${await p.locator('[data-testid^=idea-running-]').count()} · ${runningTxt.slice(0, 120)}`)
ok('Settings saved as picked', sql(`select string_agg(kind || ':' || settings::text, ' ' order by kind) from club_ideas where venue_slug = '${CLUB}' and kind in ('last_minute', 'bring_friend')`) === 'bring_friend:{"credit": 5} last_minute:{"hours": 2, "percent": 20}')
ok("The manager's suggestion is done once tried", sql(`select status from idea_suggestions where venue_slug = '${CLUB}' and kind = 'welcome'`) === 'done')
const twice = await p.evaluate(async c => (await fetch('/api/admin/ideas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, kind: 'weekly' }) })).status, CLUB)
ok('The same idea cannot run twice', twice === 409, String(twice))

// Welcome drink: a first-timer booked later today shows on Today.
const hourNow = Number(sql(`select extract(hour from now() at time zone 'Pacific/Auckland')`))
if (hourNow < 20) {
  const h = hourNow + 1
  sql(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.cara.id}', '${court}', '${today}', make_time(${h}, 30, 0), make_time(${h + 1}, 30, 0), 60, 'confirmed', 70, 'card', 'ideas-test')`)
  await visit(dp, `/admin/today?venue=${CLUB}`)
  ok('Welcome drink: Today marks a first visit', /First visit · free drink/.test(await dp.locator('[data-testid=next-up]').innerText().catch(() => '')))
} else ok('Welcome drink: (skipped late at night, no later games today)', true)

// Last-minute deal: the server charges 20% less on a court booked within 2 hours of its start.
const soon = sql(`select to_char((now() at time zone 'Pacific/Auckland') + interval '90 minutes', 'YYYY-MM-DD|HH24:MI')`)
const [sDate, sTime] = soon.split('|')
const bn = await open(b, 'ben')
await visit(bn.page, '/mybookings')
const charge = async () => {
  const id = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.ben.id}', '${court2}', '${sDate}', '${sTime}', ('${sTime}'::time + interval '60 minutes'), 60, 'pending', 1, 'card', 'ideas-test') returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
  await bn.page.evaluate(async body => (await fetch('/api/create-checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status, { bookingId: id, courtName: 'Court 1', date: sDate, time: sTime })
  const got = Number(sql(`select price_nzd from bookings where id = '${id}'`))
  sql(`delete from bookings where id = '${id}'`)
  return got
}
if (sTime > '07:00' && sTime < '21:00') {
  const lm = await charge()
  sql(`update club_ideas set status = 'stopped' where venue_slug = '${CLUB}' and kind = 'last_minute'`)
  const normal = await charge()
  sql(`update club_ideas set status = 'trying' where venue_slug = '${CLUB}' and kind = 'last_minute'`)
  ok('Last-minute: the server charges 20% less for a court 90 minutes away', normal > 1 && Math.abs(lm - Math.round(normal * 0.8 * 100) / 100) < 0.02, `last-minute ${lm}, normal ${normal}`)
} else ok('Last-minute price: (checked in the unit tests; the club is closed 90 minutes from now)', true)

// Bring a friend: a player shares their link, a friend signs up with it and plays, both get the credit.
const a = await open(b, 'alice'); const ap = a.page
await visit(ap, '/home')
ok('Bring a friend: the card shows on Home with the credit', /You both get \$5/.test(await ap.locator('[data-testid=bring-friend]').innerText().catch(() => '')))
const f = await b.newContext({ viewport: { width: 390, height: 844 } }); const fp = await f.newPage()
await fp.goto(`${BASE}/auth/signup?with=email&ref=${PEOPLE.alice.id}&club=${CLUB}`, { waitUntil: 'networkidle' })
await fp.fill('#signup-name', 'Rui Friend'); await fp.fill('#signup-email', FRIEND); await fp.fill('#signup-mobile', '021 555 0188'); await fp.fill('#signup-password', 'pw12345678')
await fp.locator('button[type=submit]').click()
await fp.waitForURL(/onboarding|home|book/, { timeout: 15000 }).catch(() => {})
await fp.waitForTimeout(1500)
const friendId = sql(`select id from auth.users where email = '${FRIEND}'`)
ok('…signing up with the link records who brought them', !!friendId && sql(`select referrer_id || '|' || status from referrals where friend_id = '${friendId}'`) === `${PEOPLE.alice.id}|waiting`)
await cron()
ok('…no credit before the friend has played', sql(`select count(*) from gift_cards where source = 'reward'`) === '0')
sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  values ('${friendId}', '${court}', '${today}'::date - 1, '06:00', '07:00', 60, 'confirmed', 70, 'card', 'ideas-test')`)

// Weekly regulars: Ben booked Tuesdays at 6 am twice.
sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  select '${PEOPLE.ben.id}', '${court}', d, '06:00', '07:00', 60, 'confirmed', 70, 'card', 'ideas-test'
  from (values ('${today}'::date - 14), ('${today}'::date - 7)) v(d)`)
const r1 = await cron()
ok('The 15-minute job runs the ideas', r1?.ideas != null, JSON.stringify(r1))
ok('Bring a friend: both get the credit as club gift credit, once', sql(`select count(*) || '|' || sum(amount_cents) from gift_cards where source = 'reward' and venue_slug = '${CLUB}' and redeemed_by in ('${PEOPLE.alice.id}', '${friendId}')`) === '2|1000'
  && sql(`select status from referrals where friend_id = '${friendId}'`) === 'rewarded')
ok('…and both are told', sql(`select count(*) from notifications where type = 'referral_credit' and user_id in ('${PEOPLE.alice.id}', '${friendId}')`) === '2')
ok('Weekly regulars: Ben gets one note about his weekly game', sql(`select count(*) from notifications where type = 'weekly_offer' and user_id = '${PEOPLE.ben.id}'`) === '1')
await cron()
ok('Running the job again tells nobody twice and pays nothing twice', sql(`select count(*) from notifications where type = 'weekly_offer'`) === '1' && sql(`select count(*) from gift_cards where source = 'reward'`) === '2')
const giftReport = await p.evaluate(async c => (await fetch(`/api/admin/gift-cards?venueSlug=${c}`)).json().catch(() => ({})), CLUB)
ok('Reward credit stays out of gift card sales', JSON.stringify(giftReport).length > 2 && !JSON.stringify(giftReport).includes('"soldCents":1000'), JSON.stringify(giftReport).slice(0, 160))

// Keep and stop.
await visit(p, `/admin/suggestions?venue=${CLUB}`)
await p.locator('[data-testid=idea-running-weekly] [data-testid=idea-keep]').click(); await p.waitForTimeout(900)
ok('Keep it: the idea runs for good', sql(`select status || '|' || coalesce(ends_on::text, '-') from club_ideas where venue_slug = '${CLUB}' and kind = 'weekly'`) === 'kept|-')
await p.locator('[data-testid=idea-running-last_minute] [data-testid=idea-stop]').click(); await p.waitForTimeout(900)
ok('Stop: the idea ends and its card is back in Start here', sql(`select status from club_ideas where venue_slug = '${CLUB}' and kind = 'last_minute'`) === 'stopped' && await p.locator('[data-testid=idea-try-last_minute]').count() === 1)
const stopTest = sql(`select id from price_tests where venue_slug = '${CLUB}' and title like 'Happy hour%'`)
await p.evaluate(async ([c, id]) => fetch('/api/admin/price-tests', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, id, action: 'stop' }) }), [CLUB, stopTest])
ok('Stopping happy hour from the price tests stops the idea too', sql(`select status from club_ideas where venue_slug = '${CLUB}' and kind = 'happy_hour'`) === 'stopped')

// A player can't reach Ideas.
await visit(ap, '/admin/suggestions'); await ap.waitForURL(u => !String(u).includes('/admin/suggestions'), { timeout: 15000 }).catch(() => {}) // the address follows the server's no a moment later
ok('A player is sent away from Ideas', !ap.url().includes('/admin/suggestions'))
ok('No page errors', [d, o, a, bn].every(x => x.errors.length === 0), [...d.errors, ...o.errors, ...a.errors, ...bn.errors].join(' | '))
clean()
await done(b)
