// A manager moves a game without dragging: the day on one phone screen, a list of times with the free courts, one tap, and
// a few seconds to undo before the players hear about it.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`, R = 'set session_replication_role = replica;', { alice, ben, cara } = PEOPLE
// batch3 leaves a fifth court behind; off for this test, which counts on the club's own four.
const extra = sql(`select coalesce(string_agg(id::text, ','), '') from courts where venue_slug = '${C}' and is_active and name !~ '^Court [1-4]$'`).split(',').filter(Boolean), setExtra = on => extra.length && sql(`update courts set is_active = ${on} where id in (${extra.map(x => `'${x}'`).join(',')})`)
setExtra(false)
const cs = sql(`select id from courts where venue_slug = '${C}' and is_active order by name`).split('\n'), day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`), N = 9
const wipe = () => sql(`${R} delete from notifications where type like 'booking_rescheduled%'; delete from open_matches where booking_id in (select id from bookings where notes like '%move-list'); delete from booking_splits where booking_id in (select id from bookings where notes like '%move-list'); delete from game_chat_messages where booking_id in (select id from bookings where notes like '%move-list'); delete from bookings where notes like '%move-list'`)
wipe(); sql(`${R} delete from bookings where court_id in (${cs.map(c => `'${c}'`).join(',')}) and date in (${T} + ${N}, ${T} + ${N + 1})`)
const make = (who, court, from, to, status = 'confirmed') => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${who}', '${court}', ${T} + ${N}, '${from}', '${to}', extract(epoch from ('${to}'::time - '${from}'::time)) / 60, '${status}', 60, 'card', 'move-list') returning id`)
const id = make(alice.id, cs[0], '09:00', '10:30'); make(cara.id, cs[1], '09:00', '10:30', 'pending'); make(cara.id, cs[2], '11:00', '12:00')
sql(`${R} insert into booking_splits (booking_id, user_id, amount_nzd, status) values ('${id}', '${ben.id}', 20, 'pending'); insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes) values ('${id}', '${alice.id}', '${C}', '${cs[0]}', ${T} + ${N}, '09:00', '10:30', 'public', 'casual', 1, 7, 4, 'move-list')`)
const at = () => sql(`select to_char(date, 'YYYY-MM-DD') || ' ' || left(start_time::text, 5) || ' ' || court_id from bookings where id = '${id}'`), told = who => Number(sql(`select count(*) from notifications where user_id = '${who}' and type like 'booking_rescheduled%'`)), play = () => sql(`select court_id from open_matches where booking_id = '${id}'`)
const pic = async (p, n) => { if (process.env.PICS) { await p.waitForTimeout(500); console.log(`PIC|${n}|` + (await p.screenshot()).toString('base64')) } }
const b = await chromium.launch(), tz = { timezoneId: 'Pacific/Auckland' }, phone = w => ({ viewport: { width: w, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark', ...tz })
const board = async p => { await visit(p, `/admin?tab=board&venue=${C}`); await p.locator('[data-testid=board-title]').waitFor(); await p.getByRole('button', { name: 'day', exact: true }).click(); for (let i = 0; i < N; i++) await p.locator('[data-testid=board-next]').click(); await p.waitForTimeout(300) }
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
try {
  const s = await open(b, 'desk', phone(375)), p = s.page; await board(p)
  const game = who => p.locator('[data-testid=day-phone-game]:visible', { hasText: who })
  ok('Phone: the day shows every game, and says how many', await game('Alice').count() === 1 && await game('Cara').count() === 2 && /3 games/.test(await p.locator('[data-testid=day-count]').innerText()), await p.locator('[data-testid=day-count]').innerText())
  ok('…the whole width fits, and names are not cut', await fits(p) && await game('Alice').locator('span').first().evaluate(e => e.scrollWidth <= e.clientWidth))
  await pic(p, 'top')
  await p.locator('[data-testid=day-phone]').evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 90)); await pic(p, 'day')
  await game('Alice').click(); await p.locator('[data-testid=booking-details] [data-testid=sheet-action]:visible').waitFor(); await pic(p, 'details')
  await p.locator('[data-testid=booking-details] [data-testid=sheet-action]:visible').click()
  const x = p.locator('[data-testid=move-game]'); await x.waitFor(); await pic(p, 'list')
  const rows = x.locator('[data-testid=move-game-row]'), go = x.locator('[data-testid=sheet-action]'), court = (r, n) => rows.nth(r).locator('[data-testid=move-game-court]').nth(n)
  ok('Tap a game, Move this game: the same time first, then later', /9:00 am[\s\S]*Same time/.test(await rows.nth(0).innerText()) && /9:30 am[\s\S]*30 min later/.test(await rows.nth(1).innerText()))
  ok('…taken courts can\'t be tapped, and a free one is already picked', await court(0, 0).isDisabled() && await court(0, 1).isDisabled() && await court(0, 2).getAttribute('aria-pressed') === 'true' && /Court 3, 9:00 am/.test(await go.innerText()), await go.innerText())
  ok('…courts are big enough to tap, and it all fits', await court(0, 2).evaluate(e => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 }) && await fits(p) && await x.evaluate(e => e.scrollWidth <= e.clientWidth + 1))
  ok('…half past nine on Court 3 clashes with eleven, so it is taken; ten to eleven thirty too', await court(2, 2).isDisabled() && !(await court(1, 3).isDisabled()))
  await x.getByText('Earlier times').click(); ok('…earlier times are one tap away', /2 hours earlier/.test(await rows.nth(0).innerText()), await rows.nth(0).innerText())
  await go.click(); const undo = p.locator('[data-testid=undo-move]'); await undo.waitFor(); await pic(p, 'moved')
  ok('One tap moves it, and the Play page follows', at() === `${day(N)} 09:00 ${cs[2]}` && play() === cs[2], at())
  ok('…the list closes, and nobody has been told yet', await x.count() === 0 && told(alice.id) === 0)
  await undo.click(); await p.getByText('Put back. Nobody was told.').waitFor({ timeout: 8000 })
  ok('Undo puts it back, the Play page too', at() === `${day(N)} 09:00 ${cs[0]}` && play() === cs[0], at())
  await p.waitForTimeout(12000); ok('…and the players never hear about it', told(alice.id) === 0 && told(ben.id) === 0)

  await game('Alice').click(); await p.locator('[data-testid=booking-details] [data-testid=sheet-action]:visible').click(); await x.waitFor()
  await x.locator('[data-testid=move-game-day]').nth(1).click(); ok('Another day: its own court counts too', !(await court(0, 0).isDisabled()) && await rows.nth(0).innerText().then(t => /9:00 am/.test(t)))
  await court(2, 1).click(); await go.click(); await undo.waitFor(); ok('…and it goes there, with the Board following', at() === `${day(N + 1)} 10:00 ${cs[1]}` && await game('Alice').first().waitFor({ timeout: 10000 }).then(() => true, () => false), at())
  await p.goto('about:blank') // the manager closes the app straight away
  for (let i = 0; i < 40 && told(ben.id) === 0; i++) await new Promise(r => setTimeout(r, 500))
  await new Promise(r => setTimeout(r, 1500)); ok('Left alone: the players are told once each, even if the manager closes the app', told(alice.id) === 1 && told(ben.id) === 1, `${told(alice.id)} ${told(ben.id)}`)

  const small = (await open(b, 'desk', phone(320))).page; await board(small); await small.locator('[data-testid=board-next]').click(); ok('Smallest phone: the day fits', await fits(small)); await small.locator('[data-testid=day-phone-game]:visible', { hasText: 'Alice' }).click(); await small.locator('[data-testid=booking-details] [data-testid=sheet-action]:visible').click(); const y = small.locator('[data-testid=move-game]'); await y.waitFor()
  ok('…and so does the list, each time on one line', await fits(small) && await y.locator('[data-testid=move-game-row]').first().evaluate(e => e.getBoundingClientRect().height < 75) && await y.evaluate(e => e.scrollWidth <= e.clientWidth + 1)); await pic(small, 'small')
  sql(`${R} insert into courts (name, type, venue_slug, price_per_hour, is_active) select n, type, venue_slug, price_per_hour, true from courts, unnest(array['Court 77', 'Centre Court']) n where id = '${cs[0]}'`)
  const six = (await open(b, 'desk', phone(320))).page; await board(six); await six.locator('[data-testid=board-next]').click(); const g6 = six.locator('[data-testid=day-phone-game]:visible', { hasText: 'Alice' }); await g6.waitFor()
  ok('Six courts on the smallest phone: the page still fits, the day slides sideways', await fits(six) && await g6.locator('span').first().evaluate(e => e.scrollWidth <= e.clientWidth)); await six.locator('[data-testid=day-phone]').evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 90)); await pic(six, 'six-day'); await g6.click()
  await six.locator('[data-testid=booking-details] [data-testid=sheet-action]:visible').click(); const z = six.locator('[data-testid=move-game]'); await z.waitFor(); await pic(six, 'six-list')
  ok('…and the list keeps each court number in its own place, on two even lines', await z.evaluate(e => { const n = [...e.querySelectorAll('[data-testid=move-game-row]')[0].querySelectorAll('button')].map(x => x.getBoundingClientRect()); return n.length === 6 && e.scrollWidth <= e.clientWidth + 1 && n[0].left === n[3].left && n[2].top === n[0].top && n[5].top === n[3].top })); sql(`${R} delete from courts where venue_slug = '${C}' and name in ('Court 77', 'Centre Court')`)

  const w = (await open(b, 'desk', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark', ...tz })).page; await board(w); await w.locator('[data-testid=board-next]').click()
  ok('Computer: the wide grid, as before', await w.locator('[data-testid=day-block]:visible').count() === 1 && await w.locator('[data-testid=day-phone]:visible').count() === 0)
  await w.locator('[data-testid=day-block]:visible').click(); await w.locator('[data-testid=move-this]:visible').click(); await w.locator('[data-testid=move-game]').waitFor(); await pic(w, 'computer'); await w.locator('[data-testid=move-game] [data-testid=sheet-action]').click(); await w.locator('[data-testid=undo-move]').waitFor()
  ok('…with the same button and undo there', !at().endsWith(cs[1]), at()); await w.locator('[data-testid=undo-move]').click(); await w.getByText('Put back.').waitFor(); ok('…which puts it back', at() === `${day(N + 1)} 10:00 ${cs[1]}`, at())

  const out = await (await open(b, 'alice')).page.evaluate(async d => (await fetch('/api/admin/reschedule-booking/tell', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })).status, { bookingId: id, was: { date: day(N), start: '09:00', courtId: cs[0] }, to: { date: day(N + 1), start: '10:00', courtId: cs[1] } })
  ok('A player can\'t send those messages', out === 403, out)
  ok('No errors on the page', s.errors.length === 0, JSON.stringify(s.errors).slice(0, 300))
} finally { wipe(); sql(`${R} delete from courts where venue_slug = '${C}' and name in ('Court 77', 'Centre Court')`); setExtra(true) }
await done(b)
