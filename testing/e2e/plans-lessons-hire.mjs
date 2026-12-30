// Memberships, lessons and gear hire when it doesn't go to plan: paying for a plan twice, renewing before it ends, a plan
// that runs out, switching to Casual with paid time left, a lesson moved to when the coach is off, gear paid for too late.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
const psql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), R = 'set session_replication_role = replica;'
const idIn = t => t.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l)), { alice, ben, cara } = PEOPLE, CLUB = 'auckland-takapuna', N = 'plh-test', T = `(now() at time zone 'Pacific/Auckland')::date`
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const refunds = async () => (await fetch('http://localhost:12111/test/refunds')).json(), piOf = u => `pi_test_${u.split('_').pop()}`, back = async u => (await refunds()).some(r => r.payment_intent === piOf(u))
const last = (w, like) => psql(`select message from notifications where user_id = '${w.id}' and message ilike '${like}' order by created_at desc limit 1`)
const day = n => psql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`), was = psql(`select string_agg(id || '=' || coalesce(membership_tier, 'casual') || '=' || coalesce(home_venue_slug, ''), ',') from profiles where id in ('${alice.id}', '${ben.id}', '${cara.id}')`)
const clean = () => psql(`${R} delete from booking_hires where booking_id in (select id from bookings where notes = '${N}'); delete from bookings where notes = '${N}' or coach_id in (select id from coaches where name = 'Early Coach'); delete from coaches where name = 'Early Coach'; delete from membership_subscriptions where user_id in ('${alice.id}', '${ben.id}', '${cara.id}'); delete from notifications where user_id in ('${alice.id}', '${ben.id}', '${cara.id}')`)
clean(); psql(`${R} update profiles set home_venue_slug = '${CLUB}', membership_tier = 'casual' where id in ('${alice.id}', '${ben.id}', '${cara.id}')`)
const b = await chromium.launch(), all = [], SE = { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }
const who = async (n, path = '/membership') => { const s = await open(b, n, SE); all.push(s); await visit(s.page, path); return s.page }
const [ap, bp, cp] = await Promise.all([who('alice'), who('ben'), who('cara')])
const post = (p, u, x) => p.evaluate(async ([a, c]) => { const r = await fetch(a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [u, x])
const pay = async (ctx, url) => { const p = await ctx.newPage(); await p.goto(url); await p.getByTestId('pay').click(); await p.waitForTimeout(1500); await p.close() }
const tier = w => psql(`select membership_tier from profiles where id = '${w.id}'`), subs = (w, st = 'active') => psql(`select count(*) from membership_subscriptions where user_id = '${w.id}' and status = '${st}'`)
const daysLeft = w => Number(psql(`select round(extract(epoch from (max(ends_at) - now())) / 86400) from membership_subscriptions where user_id = '${w.id}' and status = 'active'`))
const job = () => fetch(`${BASE}/api/cron/expire-memberships`, { headers: { authorization: 'Bearer cron_test_padelmate' } })

// ── Memberships
const m1 = await post(ap, '/api/checkout-membership', { planKey: 'club' }), m2 = await post(ap, '/api/checkout-membership', { planKey: 'club' })
await pay(ap.context(), m1.j.url)
ok('A plan is paid for: on for a month', tier(alice) === 'club' && subs(alice) === '1' && daysLeft(alice) >= 28 && daysLeft(alice) <= 31, `${tier(alice)} ${daysLeft(alice)}`)
await pay(ap.context(), m2.j.url)
ok('Paying for the same plan twice: the second payment goes straight back', await back(m2.j.url) && !await back(m1.j.url) && subs(alice) === '1' && /already/i.test(last(alice, '%plan%already%')), `${subs(alice)} ${last(alice, '%plan%')}`)
const again = async url => { const s = await (await fetch(`http://localhost:12111/v1/checkout/sessions/${url.split('/').pop()}`)).json(), ev = JSON.stringify({ id: 'evt_again', object: 'event', type: 'checkout.session.completed', data: { object: s } }), t = Math.floor(Date.now() / 1000)
  return (await fetch(`${BASE}/api/stripe-webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${crypto.createHmac('sha256', 'whsec_test_padelmate').update(`${t}.${ev}`).digest('hex')}` }, body: ev })).status }
ok('Stripe repeating itself changes nothing', await again(m1.j.url) === 200 && subs(alice) === '1' && !await back(m1.j.url), subs(alice))
psql(`${R} update membership_subscriptions set started_at = now() - interval '20 days', created_at = now() - interval '20 days', ends_at = now() + interval '10 days' where user_id = '${alice.id}'`)
const m3 = await post(ap, '/api/checkout-membership', { planKey: 'club' }); await pay(ap.context(), m3.j.url)
ok('Renewing with 10 days left keeps those days', daysLeft(alice) >= 38 && daysLeft(alice) <= 41 && !await back(m3.j.url), String(daysLeft(alice)))
psql(`${R} update membership_subscriptions set ends_at = now() - interval '1 hour' where user_id = '${alice.id}' and created_at < now() - interval '1 day'; insert into membership_subscriptions (user_id, tier, status, started_at, ends_at) values ('${ben.id}', 'pro', 'active', now() - interval '31 days', now() - interval '1 hour'); update profiles set membership_tier = 'pro' where id = '${ben.id}'`)
ok('The daily job runs', (await job()).status === 200)
ok('Someone who renewed keeps their plan', tier(alice) === 'club' && !last(alice, '%has ended%'), tier(alice))
ok('Someone whose plan ran out is told, by name, once', tier(ben) === 'casual' && /Pro plan.*has ended/.test(last(ben, '%has ended%')) && (await job(), psql(`select count(*) from notifications where user_id = '${ben.id}' and message like '%has ended%'`)) === '1', last(ben, '%plan%'))
await visit(ap, '/membership')
ok('Membership says when the plan runs until', /until \d{1,2} \w{3}/.test(await ap.innerText('[data-testid=plan-hero]')), (await ap.innerText('[data-testid=plan-hero]')).replace(/\n/g, ' ').slice(0, 160))
await ap.locator('[data-testid=plan-row]', { hasText: 'Casual' }).click(); await ap.getByRole('button', { name: 'Choose Casual' }).click(); await ap.waitForTimeout(900)
ok('Switching to Casual with paid time left asks first', tier(alice) === 'club' && /until \d{1,2} \w{3}[\s\S]*(refund|back)/i.test(await ap.innerText('body')), tier(alice))
const yes = ap.getByRole('button', { name: /^Switch to Casual$/ }); if (await yes.count()) await yes.last().click(); await until(async () => tier(alice) === 'casual' && subs(alice) === '0')
ok('…then switches, and the old plan is closed', tier(alice) === 'casual' && subs(alice) === '0', `${tier(alice)} ${subs(alice)}`)
await cp.evaluate(() => { window.__same = 1; window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })) }); await cp.waitForTimeout(1500)
ok('Coming back from the payment page loads the page fresh, so no button is stuck', await cp.evaluate(() => !window.__same)); await cp.waitForLoadState('networkidle')
await cp.route('**/api/checkout-membership', r => r.abort()); await cp.locator('[data-testid=plan-row]', { hasText: 'Club' }).click(); await cp.getByRole('button', { name: 'Choose Club' }).click(); await cp.waitForTimeout(900)
ok('No connection: the Pay button comes back', await cp.getByRole('button', { name: 'Choose Club' }).isEnabled())

// ── A lesson with a coach who only works mornings
const week = JSON.stringify(Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, { open: '08:00', close: '12:00' }])))
const shape = psql(`select hours::text from coaches where hours is not null limit 1`)
const coach = idIn(psql(`${R} insert into coaches (venue_slug, name, price_60, hours, active) values ('${CLUB}', 'Early Coach', 90, '${week}', true) returning id`))
const free = await ap.evaluate(async ([c, d]) => (await (await fetch(`/api/lessons/times?coach=${c}&date=${d}&minutes=60`)).json()).times, [coach, day(9)])
ok('The coach works 8 to 12', free?.length > 0 && free.every(t => t >= '08:00' && t <= '11:00'), JSON.stringify(free) + shape.slice(0, 80))
const lb = await post(ap, '/api/lessons/book', { coachId: coach, date: day(9), time: free?.[0] ?? '08:00', minutes: 60 }); psql(`${R} update bookings set stripe_payment_id = 'pi_plh_l', notes = '${N}' where id = '${lb.j.bookingId}'`)
const rows = await ap.evaluate(async ([i, d]) => (await (await fetch(`/api/reschedule-booking?bookingId=${i}&date=${d}`)).json()).rows, [lb.j.bookingId, day(10)])
ok('Changing a lesson offers only times the coach works', rows?.length > 0 && rows.every(r => r.start >= '08:00' && r.start <= '11:00'), JSON.stringify((rows ?? []).map(r => r.start)).slice(0, 200))
const mv = await post(ap, '/api/reschedule-booking', { bookingId: lb.j.bookingId, newDate: day(10), newStartTime: '15:00' })
ok('…and the server refuses any other', mv.s === 400 && /Early/.test(mv.j.error ?? '') && psql(`select left(start_time::text, 5) from bookings where id = '${lb.j.bookingId}'`) !== '15:00', JSON.stringify(mv))
const lp = await cp.context().newPage(); await lp.route('**/api/create-checkout', r => r.abort()); await visit(lp, `/lessons?club=${CLUB}`)
await lp.locator('[data-testid=lesson-coach]', { hasText: 'Early Coach' }).click(); await lp.locator('[data-testid=lesson-day]').nth(5).click(); await lp.locator('[data-testid=lesson-time]').first().click(); await lp.click('[data-testid=lesson-continue]'); await lp.click('[data-testid=lesson-pay]')
await lp.waitForURL(/mybookings\?open=/, { timeout: 8000 }).catch(() => {})
ok('A lesson whose payment page won’t open: lands on the held lesson with Finish paying', /mybookings\?open=/.test(lp.url()) && await until(() => lp.isVisible('[data-testid=booking-finish-pay]')), lp.url()); await lp.close()

// ── Gear hire: two rackets at the club
psql(`${R} insert into club_hire (venue_slug, enabled, racket_price, racket_stock, balls_price) values ('${CLUB}', true, 5, 2, 8) on conflict (venue_slug) do update set enabled = true, racket_price = 5, racket_stock = 2, balls_price = 8`)
const court = n => psql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name offset ${n} limit 1`)
const game = (w, n, h, d = 11) => idIn(psql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${w.id}', '${court(n)}', ${T} + ${d}, '${h}:00', '${h}:30', 30, 'confirmed', 40, 'card', 'pi_plh_${h}_${n}', '${N}') returning id`))
const paidGear = g => psql(`select coalesce(sum(rackets), 0) from booking_hires where booking_id = '${g}' and status = 'paid'`)
const g1 = game(ben, 0, '06'), h1 = await post(bp, '/api/hire', { bookingId: g1, rackets: 2, balls: 0 }), h2 = await post(bp, '/api/hire', { bookingId: g1, rackets: 2, balls: 0 })
ok('Coming back from the payment page and trying again isn’t blocked by your own hold', h1.s === 200 && h2.s === 200, JSON.stringify([h1.s, h2]))
await pay(bp.context(), h1.j.url); if (h2.j.url) await pay(bp.context(), h2.j.url)
ok('Paying on both pages: one lot of gear, the other payment goes back', paidGear(g1) === '2' && !!h2.j.url && (await back(h1.j.url)) !== (await back(h2.j.url)) && /already/.test(last(ben, '%already paid for your gear%')), `${paidGear(g1)} ${last(ben, '%gear%')}`)
const g2 = game(ben, 0, '07'), g3 = game(cara, 1, '07'), l1 = await post(bp, '/api/hire', { bookingId: g2, rackets: 2, balls: 0 })
psql(`update booking_hires set created_at = now() - interval '25 minutes' where booking_id = '${g2}'`); const l2 = await post(cp, '/api/hire', { bookingId: g3, rackets: 2, balls: 0 }); await pay(cp.context(), l2.j.url); await pay(bp.context(), l1.j.url)
ok('Paid after the hold ran out and the rackets had gone: refunded and told, never double hired', paidGear(g3) === '2' && paidGear(g2) === '0' && await back(l1.j.url) && !await back(l2.j.url) && /rackets/.test(last(ben, '%rackets%refund%')), `${paidGear(g3)} ${paidGear(g2)} ${last(ben, '%racket%')}`)
const g4 = game(ben, 0, '08'), l3 = await post(bp, '/api/hire', { bookingId: g4, rackets: 1, balls: 1 }); psql(`update booking_hires set created_at = now() - interval '25 minutes' where booking_id = '${g4}'`); await pay(bp.context(), l3.j.url)
ok('Paid late with rackets still there: they get them', paidGear(g4) === '1' && !await back(l3.j.url), paidGear(g4))

clean(); psql(`delete from club_hire where venue_slug = '${CLUB}'`); for (const x of was.split(',')) { const [i, m, h] = x.split('='); psql(`${R} update profiles set membership_tier = '${m}', home_venue_slug = ${h ? `'${h}'` : 'null'} where id = '${i}'`) }
ok('No page errors', all.every(s => s.errors.length === 0), all.flatMap(s => s.errors).slice(0, 3).join(' | '))
await done(b)
