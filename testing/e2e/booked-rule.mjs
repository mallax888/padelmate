// A game keeps the cancellation rule it was booked under. The club makes its rule stricter: a game already booked still
// gives everything back, a new one follows the new rule. Tournament entries the same, and nothing a browser sends counts.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const run = a => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-v', 'ON_ERROR_STOP=1', '-At', '-q', ...a]).toString().trim(), sql = q => run(['-c', q])
const { alice, ben } = PEOPLE, C = 'auckland-takapuna', N = 'booked-rule', R = 'set session_replication_role = replica;', NOW = `(now() at time zone 'Pacific/Auckland')`, CUP = 'Booked Rule Cup'
const refunds = async pi => (await (await fetch('http://localhost:12111/test/refunds')).json()).filter(r => r.payment_intent === pi)
const post = (p, u, x) => p.evaluate(async ([v, y]) => { const r = await fetch(v, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(y) }); return { status: r.status, ...(await r.json().catch(() => ({}))) } }, [u, x])
const wasRule = sql(`select coalesce((select free_hours || '|' || after_action from cancellation_rules where venue_slug = '${C}'), '')`)
const courts = sql(`select id from courts where venue_slug = '${C}' and is_active order by name desc limit 3`).split('\n')
const clean = () => sql(`${R} delete from bookings where notes = '${N}'; delete from tournament_entries where tournament_id in (select id from tournaments where name = '${CUP}'); delete from tournament_players where tournament_id in (select id from tournaments where name = '${CUP}'); delete from tournaments where name = '${CUP}'`)
clean(); sql(`delete from cancellation_rules where venue_slug = '${C}'`)
// Made the ordinary way (so the database copies the rule on). `soon` then puts it exactly 30 hours from now, on a court free that day.
let k = 0
const free = sql(`select id from courts where venue_slug = '${C}' and is_active and id not in (select court_id from bookings where date between ${NOW}::date + 1 and ${NOW}::date + 2 and status <> 'cancelled') order by name limit 2`).split('\n')
const book = (soon = null, extra = '', v = '') => { const pi = `pi_rule_${process.pid}_${++k}`, id = sql(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes${extra}) values ('${alice.id}', '${courts[k % 3]}', ${NOW}::date + 9, '${String(8 + k).padStart(2, '0')}:00', '${String(9 + k).padStart(2, '0')}:00', 60, 'confirmed', 60, 'card', '${pi}', '${N}'${v}) returning id`)
  if (soon !== null) sql(`${R} update bookings set court_id = '${free[soon]}', date = (${NOW} + interval '30 hours')::date, start_time = date_trunc('minute', ${NOW} + interval '30 hours')::time, end_time = '24:00' where id = '${id}'`); return { id, pi } }
const rule = id => sql(`select coalesce(cancel_hours::text, '-') || ' ' || coalesce(cancel_after, '-') from bookings where id = '${id}'`)
const b = await chromium.launch()
try {
  const [o, a, bn] = await Promise.all([open(b, 'owner'), open(b, 'alice', { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }), open(b, 'ben')]), p = a.page
  const one = book(0), two = book(), gone = book()
  ok('Booked at a club that never changed its rule: 24 hours, then half', rule(one.id) === '24 half', rule(one.id))
  const set = await post(o.page, '/api/admin/cancellation-rule', { venueSlug: C, freeHours: 48, after: 'keep' }); ok('The club changes to 48 hours, then keep it all', set.status === 200, JSON.stringify(set))
  const late = book(1), sly = book(null, ', cancel_hours, cancel_after', `, 2, 'half'`)
  ok('A new game gets the new rule; the ones already booked keep theirs', rule(late.id) === '48 keep' && rule(one.id) === '24 half', `${rule(late.id)} / ${rule(one.id)}`)
  ok('…and a browser can’t send a kinder one', rule(sly.id) === '48 keep', rule(sly.id))

  await visit(p, `/mybookings?open=${one.id}`); let t = await p.locator('body').innerText()
  ok('My bookings, 30 hours before, the older game: full refund, and it can be changed', /Cancel booking\s+full refund/.test(t) && /Change booking\s+pay any difference/.test(t))
  ok('…and one line says why two games differ', /Each booking keeps the cancellation rule it was made under/.test(t))
  await visit(p, `/mybookings?open=${late.id}`); t = await p.locator('body').innerText(); ok('…the newer game: no refund', /Cancel booking\s+no refund/.test(t) && /Change booking\s+closed 48 hours before/.test(t))
  const mv = await post(p, '/api/reschedule-booking', { bookingId: late.id, newDate: sql(`select ${NOW}::date + 8`), newStartTime: '11:00' }); ok('Changing the newer game is too late', mv.status === 400 && /48 hours/.test(mv.error), mv.error)
  let r = await post(p, '/api/cancel-booking', { bookingId: one.id, moneyTo: 'card' }), back = await refunds(one.pi)
  ok('Cancelling the older game gives all of it back', r.status === 200 && back.length === 1 && (back[0].amount === null || back[0].amount === 6000), JSON.stringify([r, back]))
  r = await post(p, '/api/cancel-booking', { bookingId: late.id, moneyTo: 'card' }); ok('Cancelling the newer one gives nothing back, as it said', r.status === 200 && (await refunds(late.pi)).length === 0 && !r.creditAmount, JSON.stringify(r))
  await post(o.page, '/api/admin/cancellation-rule', { venueSlug: C, freeHours: 6, after: 'half' }); ok('The rule changes again: still nothing moves on a booked game', rule(two.id) === '24 half' && rule(sly.id) === '48 keep')

  // Running the change on a database with games in it: only the ones with no rule yet are filled in, with today's rule.
  sql(`${R} update bookings set cancel_hours = null, cancel_after = null where id = '${gone.id}'`); run(['-f', 'supabase/migrations/086_booked_cancel_rule.sql'])
  ok('The database change is safe to run again, and fills in games that have no rule', rule(gone.id) === '6 half' && rule(two.id) === '24 half', `${rule(gone.id)} / ${rule(two.id)}`)

  // Tournaments: Alice enters at 24 hours, the club changes it to 72, Ben enters after.
  const cup = await post(o.page, '/api/tournaments', { name: CUP, format: 'americano', venueSlug: C, date: sql(`select ${NOW}::date + 2`), courtIds: ['tak-1'], pointsToWin: 24, totalRounds: 3, settings: { live: true }, guestNames: [], signup: { signupOpen: true, entryDollars: '25', maxPlayers: '8', refundHours: 24, waitlist: true, prizes: '' }, startTime: '18:00' })
  const enter = (w, pi) => sql(`insert into tournament_entries (tournament_id, user_id, status, amount_cents, stripe_payment_id, paid_at) values ('${cup.id}', '${w.id}', 'paid', 2500, '${pi}', now()) returning refund_hours`)
  const h1 = enter(alice, `pi_cup_a${process.pid}`); sql(`update tournaments set refund_hours = 72 where id = '${cup.id}'`); const h2 = enter(ben, `pi_cup_b${process.pid}`)
  sql(`update tournament_entries set reminded_at = now() where tournament_id = '${cup.id}'`)
  ok('Tournament entries keep the refund time they signed up under', h1 === '24' && h2 === '72' && sql(`select string_agg(refund_hours::text, ',' order by refund_hours) from tournament_entries where tournament_id = '${cup.id}'`) === '24,72', `${h1} ${h2}`)
  await visit(p, `/tournaments/${cup.id}`); await p.locator('[data-testid=signup-leave]').first().click(); ok('…so Alice is offered the money back', /get your \$25(\.00)? back/i.test(await p.locator('body').innerText()))
  const la = await post(p, '/api/tournaments/entry', { tournamentId: cup.id, action: 'leave' }), lb = await post(bn.page, '/api/tournaments/entry', { tournamentId: cup.id, action: 'leave' })
  ok('…and gets it, while Ben, who signed up after, doesn’t', la.refunded === true && lb.status === 200 && lb.refunded === false, JSON.stringify([la, lb]))
  // Off the waiting list: the rule on the day the spot is taken.
  const w = sql(`insert into tournament_entries (tournament_id, user_id, status) values ('${cup.id}', '${PEOPLE.cara.id}', 'waiting') returning id`); sql(`update tournaments set refund_hours = 12 where id = '${cup.id}'; update tournament_entries set status = 'offered' where id = '${w}'; update tournament_entries set status = 'paying' where id = '${w}'`)
  ok('Taking a spot off the waiting list goes by the rule on that day', sql(`select refund_hours from tournament_entries where id = '${w}'`) === '12')

  await visit(o.page, `/admin/setup?venue=${C}&open=cancellation`); ok('Club settings says a change is for new bookings only', /Games already booked keep the rule/.test(await o.page.locator('[data-testid=cancellation-settings]').innerText()))
  await visit(p, '/refunds'); ok('…and so does the Refunds page', /games you have already booked keep the one they were booked under/.test(await p.locator('body').innerText()))
  ok('No page errors', ![o, a, bn].some(s => s.errors.length), [o, a, bn].flatMap(s => s.errors).join(' | '))
} catch (e) { ok('Ran without an error', false, String(e).slice(0, 500)) } finally {
  clean(); sql(`delete from cancellation_rules where venue_slug = '${C}'`); if (wasRule) { const [h, w] = wasRule.split('|'); sql(`insert into cancellation_rules (venue_slug, free_hours, after_action) values ('${C}', ${h}, '${w}')`) }
  await done(b)
}
