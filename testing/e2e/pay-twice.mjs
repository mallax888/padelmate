// Booking and paying when it doesn't go to plan: two payment pages open at once, a wallet game with an old card page, a
// price that changes after the booker paid, a time that got cheaper while paying, a cancelled Open play game.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE, BASE, pickDay } from './kit.mjs'
const psql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), R = 'set session_replication_role = replica;'
const idIn = t => t.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l)), { alice, ben, cara, desk } = PEOPLE, CLUB = 'auckland-takapuna', N = 'pay-twice'
const court = psql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1`), court2 = psql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name offset 1 limit 1`)
const refunds = async () => (await fetch('http://localhost:12111/test/refunds')).json()
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const D = n => `(now() at time zone 'Pacific/Auckland')::date + ${n}`
const book = (who, day, h, o = {}) => idIn(psql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes, created_at) values ('${who.id}', '${o.court ?? court}', ${D(day)}, '${h}:00', '${h}:30', 30, 'confirmed', ${o.price ?? 40}, '${o.method ?? 'card'}', ${o.pi ? `'${o.pi}'` : 'null'}, '${N}', now() - interval '${o.age ?? 0} minutes') returning id`))
const share = (bk, by, who, o = {}) => idIn(psql(`${R} insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status, stripe_payment_id) values ('${bk}', '${by.id}', '${who.id}', ${o.amount ?? 20}, '${o.status ?? 'pending'}', ${o.pi ? `'${o.pi}'` : 'null'}) returning id`))
const col = (t, id, c) => psql(`select coalesce(${c}::text, '') from ${t} where id = '${id}'`)
const b = await chromium.launch(), all = []
const who = async (n, o) => { const s = await open(b, n, o); all.push(s); await visit(s.page, '/mybookings'); return s.page }
const [ap, bp, cp] = await Promise.all([who('alice'), who('ben'), who('cara')])
const post = (p, u, x) => p.evaluate(async ([a, c]) => { const r = await fetch(a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [u, x])
const pay = async (ctx, url) => { const p = await ctx.newPage(); await p.goto(url); await p.getByTestId('pay').click(); await p.waitForTimeout(1500); await p.close() }
const last = (w, like) => psql(`select message from notifications where user_id = '${w.id}' and message ilike '${like}' order by created_at desc limit 1`)
const CK = id => ({ bookingId: id, courtName: 'Court', date: 'd', time: 't' })

// 1. The booker pays on two payment pages
const b1 = book(alice, 12, '06'), u1 = await post(ap, '/api/create-checkout', CK(b1)), u2 = await post(ap, '/api/create-checkout', CK(b1))
await pay(ap.context(), u1.j.url); const first = col('bookings', b1, 'stripe_payment_id'); await pay(ap.context(), u2.j.url)
const r1 = await refunds(), pi2 = u2.j.url.split('_').pop()
ok('Paying for a court twice: the second payment goes straight back', r1.filter(r => r.payment_intent === `pi_test_${pi2}`).length === 1 && !r1.some(r => r.payment_intent === first) && col('bookings', b1, 'stripe_payment_id') === first, JSON.stringify(r1))
ok('…and they are told, without saying the court was released', /already paid/i.test(last(alice, '%already paid%')) && !last(alice, '%released before your payment%'), last(alice, '%paid%'))

// 2. A friend pays their share on two pages
const b2 = book(alice, 12, '07', { pi: 'pi_pt_2' }), s2 = share(b2, alice, ben), v1 = await post(bp, '/api/pay-split', { splitId: s2 }), v2 = await post(bp, '/api/pay-split', { splitId: s2 })
await pay(bp.context(), v1.j.url); await pay(bp.context(), v2.j.url)
const r2 = await refunds()
ok('Paying a share twice: the second payment goes straight back', r2.filter(r => r.payment_intent === `pi_test_${v2.j.url.split('_').pop()}`).length === 1 && !r2.some(r => r.payment_intent === `pi_test_${v1.j.url.split('_').pop()}`) && col('booking_splits', s2, 'status') === 'paid')
// …or the booker covered it while the friend's page was open
const b2b = book(alice, 12, '08', { pi: 'pi_pt_2b' }), s2b = share(b2b, alice, ben), v3 = await post(bp, '/api/pay-split', { splitId: s2b })
psql(`update booking_splits set status = 'paid', stripe_payment_id = 'pi_cover_x', covered_by = '${alice.id}' where id = '${s2b}'`); await pay(bp.context(), v3.j.url)
ok('Paying a share the booker has covered meanwhile: it goes back', (await refunds()).some(r => r.payment_intent === `pi_test_${v3.j.url.split('_').pop()}`) && /already/i.test(last(ben, '%share%already%')), last(ben, '%share%'))

// 3. Paid from the wallet, then an old card page is paid
const b3 = book(alice, 12, '09'), w1 = await post(ap, '/api/create-checkout', CK(b3))
psql(`update bookings set payment_method = 'gift', gift_cents = 4000 where id = '${b3}'`); await pay(ap.context(), w1.j.url)
ok('A game paid from the wallet isn’t paid again by card', (await refunds()).some(r => r.payment_intent === `pi_test_${w1.j.url.split('_').pop()}`) && col('bookings', b3, 'payment_method') === 'gift' && !col('bookings', b3, 'stripe_payment_id'), col('bookings', b3, 'payment_method'))
const w2 = await post(ap, '/api/create-checkout', CK(b3))
ok('…and no new payment page opens for it', w2.s === 400 && /already been paid/.test(w2.j.error), JSON.stringify(w2))

// 4. The club's price goes up after the booker paid: the friend still pays what they were asked
const b4 = book(alice, 12, '10', { pi: 'pi_pt_4', price: 37 }), s4 = share(b4, alice, ben, { amount: 18.5 })
const v4 = await post(bp, '/api/pay-split', { splitId: s4 }), pg = await bp.context().newPage(); await pg.goto(v4.j.url); const amt = await pg.textContent('[data-testid=amount]'); await pg.close()
ok('A friend’s share never changes once the booker has paid', amt.startsWith('18.50') && Number(col('bookings', b4, 'price_nzd')) === 37, `${amt} / ${col('bookings', b4, 'price_nzd')}`)

// 5. Cancelling a game that has been played
const b5 = book(alice, -1, '10', { pi: 'pi_pt_5' }), c5 = await post(ap, '/api/cancel-booking', { bookingId: b5 })
ok('A game that has started can’t be cancelled for money back', c5.s === 400 && col('bookings', b5, 'status') === 'confirmed' && psql(`select count(*) from gift_cards where booking_id = '${b5}'`) === '0', JSON.stringify(c5))

// 6. A cancelled Open play game
const b6 = book(alice, 12, '11', { pi: 'pi_pt_6' }), m6 = idIn(psql(`${R} insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes, status) values ('${b6}', '${alice.id}', '${CLUB}', '${court}', ${D(12)}, '11:00', '11:30', 'public', 'casual', 0, 7, 4, '${N}', 'full') returning id`))
psql(`${R} insert into open_match_players (match_id, player_id, status) values ('${m6}', '${alice.id}', 'accepted'), ('${m6}', '${cara.id}', 'accepted')`)
await post(ap, '/api/cancel-booking', { bookingId: b6 })
ok('Cancelling takes the game off Open play', col('open_matches', m6, 'status') === 'cancelled', col('open_matches', m6, 'status'))
ok('…and tells the players who had joined', await until(async () => /cancelled the game/.test(last(cara, '%cancelled the game%'))), last(cara, '%cancel%'))
// one left behind by an earlier version is tidied by the job
const b6b = book(alice, 12, '12', { pi: 'pi_pt_6b' }), m6b = idIn(psql(`${R} update bookings set status = 'cancelled' where id = '${b6b}'; insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes, status) values ('${b6b}', '${alice.id}', '${CLUB}', '${court}', ${D(12)}, '12:00', '12:30', 'public', 'casual', 0, 7, 4, '${N}', 'open') returning id`))

// 7. The booker covered a friend's share: the friend isn't told their money is coming back
const b7 = book(alice, 12, '13', { pi: 'pi_pt_7' }), s7 = share(b7, alice, ben, { status: 'paid', pi: 'pi_cover_7' }); psql(`update booking_splits set covered_by = '${alice.id}' where id = '${s7}'; delete from notifications where user_id = '${ben.id}'`)
await post(ap, '/api/cancel-booking', { bookingId: b7 }); await until(async () => !!last(ben, '%cancelled the game%'))
ok('A covered friend is told the game is off, not that they get a refund', !!last(ben, '%cancelled the game%') && !/refunded/.test(last(ben, '%cancelled the game%')), last(ben, '%cancelled the game%'))

// 8. The job: a payment that lands while it runs, and shares paid at the last minute
const b8 = book(alice, 12, '14', { age: 30 }), rl = await fetch(`${BASE}/api/cron/release-unpaid-bookings`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? 'cron_test_padelmate'}` } })
ok('The release job still lets go of courts nobody paid for, and tidies Open play', rl.status === 200 && col('bookings', b8, 'status') === 'cancelled' && col('open_matches', m6b, 'status') === 'cancelled', `${rl.status} ${col('bookings', b8, 'status')} ${col('open_matches', m6b, 'status')}`)

// 9. A weekly regular whose first week came out of the wallet
const reg = idIn(psql(`${R} insert into regulars (user_id, venue_slug, start_time, duration_minutes, start_date, weeks, status) values ('${alice.id}', '${CLUB}', '15:00', 30, ${D(12)}, 4, 'active') returning id`))
if (reg) { const g1 = book(alice, 12, '15', { method: 'gift' }), g2 = book(alice, 19, '15'); psql(`${R} update bookings set regular_id = '${reg}' where id in ('${g1}', '${g2}')`)
  const pa = await post(ap, '/api/regulars/pay-all', { regularId: reg }); ok('Pay every week: a week paid from the wallet isn’t charged again', pa.s === 200 && pa.j.weeks === 1, JSON.stringify(pa)) } else ok('Regular set up for the test', false)

// 10. Leaving the payment page, or losing the connection
const b10 = book(cara, 12, '16'), k10 = await post(cp, '/api/create-checkout', CK(b10)); const s10 = await (await fetch(`http://localhost:12111/v1/checkout/sessions/${k10.j.url.split('/').pop()}`)).json()
ok('Going back from the payment page lands on the booking, with Finish paying', s10.cancel_url.includes(`/mybookings?open=${b10}`), s10.cancel_url)
const mv = await post(cp, '/api/reschedule-booking', { bookingId: b10, newDate: psql(`select to_char(${D(13)}, 'YYYY-MM-DD')`), newStartTime: '16:00' })
ok('…and it can still be moved while it is unpaid', mv.s === 200, JSON.stringify(mv))
// …and a cheaper time than the open payment page was for: the difference goes back
const b10b = book(alice, 12, '17'), k10b = await post(ap, '/api/create-checkout', CK(b10b)), s10b = share(book(alice, 12, '18', { pi: 'pi_pt_10' }), alice, ben, { amount: 20 }), v10 = await post(bp, '/api/pay-split', { splitId: s10b })
const full = Math.round(Number(col('bookings', b10b, 'price_nzd')) * 100); psql(`update bookings set price_nzd = 25 where id = '${b10b}'; update booking_splits set amount_nzd = 12.5 where id = '${s10b}'`)
await pay(ap.context(), k10b.j.url); await pay(bp.context(), v10.j.url); const r10 = await refunds(), piOf = u => `pi_test_${u.split('_').pop()}`
ok('Moved to a cheaper time while paying the old price: the difference goes back, once', full > 2500 && r10.filter(r => r.payment_intent === piOf(k10b.j.url)).map(r => r.amount).join() === String(full - 2500) && col('bookings', b10b, 'paid_cents') === '2500' && /got cheaper/.test(last(alice, '%got cheaper%')), JSON.stringify(r10.slice(-3)))
ok('…the same for a friend’s share', r10.filter(r => r.payment_intent === piOf(v10.j.url)).map(r => r.amount).join() === '750' && col('booking_splits', s10b, 'status') === 'paid', JSON.stringify(r10.slice(-2)))

// 11. The booking screen: the connection drops on Pay, and Pay pressed again after coming back
const mine = () => Number(psql(`select count(*) from bookings where user_id = '${cara.id}' and status = 'confirmed' and start_time in ('10:00', '11:00') and date = (now() at time zone 'Pacific/Auckland')::date + 2`))
const book11 = async (t, plan) => { const p = await cp.context().newPage(); await p.route('**/api/create-checkout', plan); await visit(p, `/book?club=${CLUB}`); await pickDay(p, 2); await p.locator('[data-testid=length-dial]').nth(1).click(); await p.getByRole('button', { name: t }).click(); await p.click('[data-testid=court-continue]'); await p.click('[data-testid=confirm-continue]'); await p.click('[data-testid=confirm-continue]'); return p }
const had = mine(), p1 = await book11(/^10:00 am/, r => r.abort()); await p1.click('[data-testid=booking-pay-now]'); await p1.waitForURL(/mybookings\?open=/, { timeout: 10000 }).catch(() => {})
ok('Pay with no connection: lands on the held game with Finish paying, not a stuck button', /mybookings\?open=/.test(p1.url()) && await until(() => p1.isVisible('[data-testid=booking-finish-pay]')), p1.url()); await p1.close()
const p2 = await book11(/^11:00 am/, r => r.fulfill({ json: { url: 'javascript:void(0)' } })); await p2.click('[data-testid=booking-pay-now]'); await p2.waitForTimeout(1500); await p2.click('[data-testid=booking-pay-now]'); await p2.waitForURL(/mybookings\?open=/, { timeout: 10000 }).catch(() => {})
ok('Pay pressed again after coming back: the same game, not a second court', /mybookings\?open=/.test(p2.url()) && mine() === had + 2, `${p2.url()} ${mine() - had}`); await p2.close()
psql(`${R} delete from bookings where user_id = '${cara.id}' and stripe_payment_id is null and payment_method = 'card' and start_time in ('10:00', '11:00') and date = (now() at time zone 'Pacific/Auckland')::date + 2`)

psql(`${R} delete from open_match_players where match_id in (select id from open_matches where notes = '${N}'); delete from open_matches where notes = '${N}'; delete from booking_splits where booking_id in (select id from bookings where notes = '${N}'); delete from gift_cards where booking_id in (select id from bookings where notes = '${N}'); delete from game_chat_messages where booking_id in (select id from bookings where notes = '${N}'); delete from bookings where notes = '${N}'; delete from regulars where id = '${reg}'; delete from notifications where user_id in ('${alice.id}', '${ben.id}', '${cara.id}')`)
ok('No page errors', all.every(s => s.errors.length === 0), all.flatMap(s => s.errors).slice(0, 3).join(' | '))
await done(b)
