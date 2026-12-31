// Two gaps closed. A booking that moves takes its hired rackets with it, so a player is only offered times when that many
// are free; the club can still move it and is told. And open games are the ones in your country, plus where you are now.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim().split('\n').filter(x => x !== 'SET').join('\n')
const R = 'set session_replication_role = replica;', C = 'auckland-takapuna', A = PEOPLE.alice.id, B = PEOPLE.ben.id, day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const book = (who, n, d, at, tag) => { sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method, stripe_payment_id, notes) values ('${who}', (select id from courts where venue_slug = '${C}' order by name offset ${n} limit 1), '${d}', '${at}', '${at}'::time + interval '1 hour', 60, 70, 'confirmed', 'card', 'pi_mg_${tag}', 'moved-gear ${tag}')`); return sql(`select id from bookings where notes = 'moved-gear ${tag}'`) }
const hire = (id, who, n) => sql(`${R} insert into booking_hires (booking_id, user_id, venue_slug, rackets, balls, amount, currency, status) values ('${id}', '${who}', '${C}', ${n}, 0, ${n * 5}, 'nzd', 'paid')`)
const clear = () => sql(`${R} delete from open_matches where notes = 'moved-gear'; delete from booking_hires; delete from club_hire; delete from bookings where notes like 'moved-gear%'`)
const b = await chromium.launch()
try {
  clear(); const D = day(6)
  sql(`${R} insert into club_hire (venue_slug, enabled, racket_price, racket_stock, balls_price) values ('${C}', true, 5, 2, null)`)
  const mine = book(A, 0, D, '10:00', 'mine'), his = book(B, 1, D, '14:00', 'his'); hire(mine, A, 2); hire(his, B, 1)
  const { page: p } = await open(b, 'alice', { viewport: { width: 375, height: 700 } })
  const times = (id, page = p) => page.evaluate(async ([i, d]) => (await fetch(`/api/reschedule-booking?bookingId=${i}&date=${d}`)).json(), [id, D])
  const t = await times(mine), starts = t.rows.map(r => r.start)
  ok('Two rackets hired, one taken at 2:00 pm: 1:30, 2:00 and 2:30 are not offered', !['13:30', '14:00', '14:30'].some(x => starts.includes(x)) && starts.includes('13:00') && starts.includes('15:00') && t.gearShort === true, starts.join(' '))
  ok('…her own time stays, on another court', starts.includes('10:00'))
  await visit(p, `/mybookings?open=${mine}&change=start`); await p.locator('[data-testid=change-row]').first().waitFor()
  ok('…and the pop-up says why some times are missing', /only times when they.re free/.test(await p.locator('[data-testid=change-gear]').innerText().catch(() => '')))
  const move = (at, page = p) => page.evaluate(async x => { const r = await fetch('/api/reschedule-booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { s: r.status, ...(await r.json()) } }, { bookingId: mine, newDate: D, newStartTime: at, agreedCents: 0 })
  const no = await move('14:00'); ok('Asked for anyway: refused, in plain words', no.s === 400 && /rackets you hired are all taken/.test(no.error), JSON.stringify(no))
  const yes = await move('12:00'); ok('A time with enough rackets: moved', yes.s === 200 && sql(`select start_time from bookings where id = '${mine}'`) === '12:00:00', JSON.stringify(yes))
  sql(`${R} delete from booking_hires where booking_id = '${mine}'`)
  const bare = await times(mine); ok('With no rackets hired, every free time is offered', bare.rows.some(r => r.start === '14:00') && bare.gearShort === false)
  hire(mine, A, 2)
  const { page: d } = await open(b, 'desk', { viewport: { width: 1280, height: 860 } })
  const club = await d.evaluate(async x => { const r = await fetch('/api/admin/reschedule-booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }); return { s: r.status, ...(await r.json()) } }, { bookingId: mine, newStartTime: '14:00', quiet: true })
  ok('The club can still move it there, and is told about the 2 rackets', club.s === 200 && club.racketsShort === 2, JSON.stringify(club))

  // Open games: one here, one in South Africa.
  const za = sql(`select venue_slug from courts where venue_slug like 'jhb-%' order by 1 limit 1`)
  ok('(a South African club to test with)', !!za, za)
  const game = (slug, who) => sql(`${R} insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes) values ('${his}', '${who}', '${slug}', (select id from courts where venue_slug = '${slug}' limit 1), '${D}', '18:00', '19:00', 'public', 'casual', 0, 7, 4, 'moved-gear')`)
  game(C, B); if (za) game(za, B); const id = slug => sql(`select id from open_matches where notes = 'moved-gear' and venue_slug = '${slug}'`)
  sql(`${R} update profiles set home_venue_slug = '${C}' where id = '${A}'`)
  await visit(p, '/find-a-game'); await p.locator(`#game-${id(C)}`).waitFor()
  ok('Play: the game in her country shows, the one overseas does not', await p.locator(`#game-${id(za)}`).count() === 0)
  await visit(p, '/home'); ok('…nor on Home', !(await p.content()).includes(id(za)))
  await p.context().setExtraHTTPHeaders({ 'x-vercel-ip-country': 'ZA' }); await visit(p, '/find-a-game'); await p.locator(`#game-${id(C)}`).waitFor()
  ok('…travelling there, she sees both', await p.locator(`#game-${id(za)}`).count() === 1)
  sql(`${R} update open_matches set organizer_id = '${A}' where id = '${id(za)}'`); await p.context().setExtraHTTPHeaders({}); await visit(p, '/find-a-game'); await p.locator(`#game-${id(C)}`).waitFor()
  ok('…and a game of her own always shows', await p.locator(`#game-${id(za)}`).count() === 1)
} finally { clear() }
await done(b)
