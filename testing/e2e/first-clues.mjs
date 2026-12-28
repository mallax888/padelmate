// Ideas before a club has enough games for price ideas: how far along it is and what its games already show, all from
// real games; nothing made up with no games; and on an iPhone SE.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna', IN = `court_id in (select id from courts where venue_slug = '${CLUB}')`
// Every column except the ones the database works out for itself
const COLS = sql(`select string_agg(quote_ident(column_name), ', ') from information_schema.columns where table_schema = 'public' and table_name = 'bookings' and is_generated = 'NEVER'`)
// The club's own past games step aside for this test and come back after it.
const restore = () => sql(`set session_replication_role = replica; delete from bookings where notes = 'clues-seed'; create table if not exists clues_aside (like bookings); insert into bookings (${COLS}) select ${COLS} from clues_aside on conflict do nothing; drop table clues_aside;`)
restore()
sql(`set session_replication_role = replica; create table clues_aside (like bookings); insert into clues_aside select * from bookings where ${IN} and date < (now() at time zone 'Pacific/Auckland')::date; delete from bookings where id in (select id from clues_aside);`)
const b = await chromium.launch()
try {
  const o = await open(b, 'owner'); const p = o.page
  await visit(p, `/admin/suggestions?venue=${CLUB}`)
  const box = p.locator('[data-testid=suggestions-not-enough]')
  ok('No games yet: says so, and claims nothing', /No games yet/.test(await box.innerText()) && await p.locator('[data-testid=clues]').count() === 0)
  ok('…the starter ideas are still there', await p.locator('[data-testid^=starter]').count() > 0)

  // Six games on the last two Tuesdays from 6 pm, by two players who both came back, none on the last court
  const spare = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name desc limit 1`), spareName = sql(`select name from courts where id = '${spare}'`)
  sql(`set session_replication_role = replica;
  insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  select (array['${PEOPLE.alice.id}','${PEOPLE.ben.id}']::uuid[])[1 + (h % 2)], (select id from courts where venue_slug = '${CLUB}' and is_active and id <> '${spare}' order by name limit 1), d::date, make_time(h, 0, 0), make_time(h + 1, 0, 0), 60, 'confirmed', 70, 'card', 'clues-seed'
  from generate_series((now() at time zone 'Pacific/Auckland')::date - 14, (now() at time zone 'Pacific/Auckland')::date - 1, interval '1 day') d, generate_series(18, 20) h where extract(dow from d) = 2`)
  await visit(p, `/admin/suggestions?venue=${CLUB}`)
  const text = await box.innerText()
  ok('Six games: the ring counts them', /6 games in/.test(text) && await p.locator('[data-testid=clues-ring]').getAttribute('aria-label') === '6 of 40 games', text.slice(0, 120))
  ok('…and says what is still needed', /34 more, over four weeks/.test(text))
  ok('…the busiest time is the real one', /Weekdays 6–9 pm · 6 of your 6 games/.test(text), text)
  ok('…so is the time nobody has played', /Nobody’s played yet/.test(text) && /free court hours a week/.test(text))
  const courts = Number(sql(`select count(*) from courts where venue_slug = '${CLUB}' and is_active`))
  ok('…the least used court is named only when it stands out', courts <= 3 && courts > 1 ? text.includes(`${spareName}`) : !/Least used/.test(text), text)
  ok('…both players have played again', /Both your players have played again/.test(text))
  const ph = await open(b, 'owner', devices['iPhone SE'])
  await visit(ph.page, `/admin/suggestions?venue=${CLUB}`)
  ok('Phone: fits the screen', await ph.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await ph.page.locator('[data-testid=clues] li').count() >= 3)
} finally { restore() }
await done(b)
