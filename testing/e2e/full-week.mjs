// The Board's Week view when the week is full, nearly full and quiet: it says so, on a phone and a computer; the open
// times are the real ones and can be offered; one total everywhere; managers see it without offers. PICS=1 prints pictures.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', V = `venue=${C}`, R = 'set session_replication_role = replica;', NOW = `(now() at time zone 'Pacific/Auckland')::date`, M = `(date_trunc('week', ${NOW}) + interval '7 days')::date` // next week, so every day is still to come
const IN = `court_id in (select id from courts where venue_slug = '${C}')`, WEEK = `date between ${M} and ${M} + 6`
const COLS = sql(`select string_agg(quote_ident(column_name), ', ') from information_schema.columns where table_schema = 'public' and table_name = 'bookings' and is_generated = 'NEVER'`)
const restore = () => sql(`${R} delete from bookings where notes = 'full-week'; delete from waitlist where venue_slug = '${C}' and date between ${M} and ${M} + 6; create table if not exists week_aside (like bookings); insert into bookings (${COLS}) select ${COLS} from week_aside on conflict do nothing; drop table week_aside`)
restore()
sql(`${R} create table week_aside (like bookings); insert into week_aside select * from bookings where ${IN} and ${WEEK}; delete from bookings where id in (select id from week_aside)`)
const T = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const day = { open: '07:00', close: '22:00' } /* the hours every club starts with; the test club has not changed them */, open0 = Number(day.open.slice(0, 2)) * 60 + Number(day.open.slice(3, 5)), close0 = Number(day.close.slice(0, 2)) * 60 + Number(day.close.slice(3, 5)), slots = (close0 - open0) / 90
sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  select (array['${PEOPLE.alice.id}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}']::uuid[])[1 + n % 3], c.id, ${M} + d, time '${T(open0)}' + n * interval '90 minutes', time '${T(open0)}' + (n + 1) * interval '90 minutes', 90, case when n = 3 and d = 2 then 'pending' else 'confirmed' end, 105, 'card', 'full-week'
  from generate_series(0, 6) d, courts c, generate_series(0, ${Math.floor(slots) - 1}) n where c.venue_slug = '${C}' and c.is_active`)
sql(`${R} insert into waitlist (user_id, venue_slug, date, start_time, duration_minutes, status) values ('${PEOPLE.alice.id}', '${C}', ${M} + 1, '18:00', 60, 'waiting'), ('${PEOPLE.alice.id}', '${C}', ${M} + 2, '18:00', 60, 'waiting'), ('${PEOPLE.ben.id}', '${C}', ${M} + 1, '19:00', 60, 'waiting')`)
const total = Number(sql(`select count(*) from bookings where notes = 'full-week'`)), courts = Number(sql(`select count(*) from courts where venue_slug = '${C}' and is_active`))
const b = await chromium.launch(), TZ = { timezoneId: 'Pacific/Auckland' }, dpr = process.env.PICS ? 2 : 1
const pc = { ...TZ, viewport: { width: 1440, height: 900 } }, ph = { ...TZ, viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, colorScheme: 'dark', deviceScaleFactor: dpr }
const go = async (who, o) => { const s = await open(b, who, o), p = s.page; await visit(p, `/admin?tab=board&${V}`); await p.getByRole('button', { name: /next week/i }).first().click().catch(() => {}); await p.waitForTimeout(700); return s }
const pic = async (p, n) => { if (!process.env.PICS) return; await p.locator('[data-testid=week-hero]').evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 70)); await p.waitForTimeout(300); console.log('PIC|' + n + '|' + (await p.screenshot()).toString('base64')) }
const tiles = (p, st) => p.locator(`[data-testid=week-tile]:visible${st ? `[data-state=${st}]` : ''}`).count(), hero = p => p.locator('[data-testid=week-hero]').innerText()
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-testid=week-tile], [data-testid=week-chip]')].filter(e => e.offsetParent).every(e => e.scrollWidth <= e.clientWidth + 1))
try {
  const all = await Promise.all([go('owner', pc), go('owner', ph), go('desk', ph)]), [w, f, d] = all.map(s => s.page)
  ok('Computer, full week: Full house, 100%, every court and day Full', /Full house/.test(await hero(w)) && /100%/.test(await hero(w)) && await tiles(w, 'full') === courts * 7, `${(await hero(w)).replace(/\n/g, ' ')} · ${await tiles(w, 'full')}`)
  ok('…it counts the games, and the same total shows everywhere on the page', (await hero(w)).includes(`${total} games`) && (await w.locator('main').innerText()).includes(`${total} bookings`) && await w.locator('main svg text', { hasText: new RegExp(`^${total}$`) }).count() === 1)
  ok('…two people waiting, each counted once', /^2\s/.test((await w.locator('[data-testid=week-waiting]').innerText()).replace(/\n/g, ' ')))
  ok('…an unpaid game still shows on its court', await w.getByText('1 to pay').count() === courts)
  ok('Phone, full week: the same, and it fits the screen', /Full house/.test(await hero(f)) && await tiles(f, 'full') === courts * 7 && await fits(f))
  await pic(w, 'full-pc'); await pic(f, 'full-phone')
  // Nearly full: three gaps
  sql(`${R} delete from bookings where notes = 'full-week' and ((date = ${M} + 2 and start_time = '${T(open0)}' and court_id = (select id from courts where venue_slug = '${C}' and is_active order by name limit 1)) or (date = ${M} + 3 and start_time in ('${T(open0 + 360)}', '${T(open0 + 450)}') and court_id = (select id from courts where venue_slug = '${C}' and is_active order by name offset 1 limit 1)))`)
  for (const s of all) await s.ctx.close()
  const near = await Promise.all([go('owner', pc), go('owner', ph), go('desk', ph)]), [w2, f2, d2] = near.map(s => s.page)
  ok('Nearly full: says so and how much is left', /Nearly full/.test(await hero(f2)) && /4\.5 hours left/.test(await hero(f2)) && !/100%/.test(await hero(f2)), (await hero(f2)).replace(/\n/g, ' '))
  ok('…only the two courts with a gap look different', await tiles(f2, 'part') === 2 && await tiles(f2, 'full') === courts * 7 - 2 && await fits(f2))
  const list = await f2.locator('[data-testid=week-still-open]').innerText(); ok('…and lists the real open times', /Court 1/.test(list) && /7:00–8:30 am/.test(list) && /1:00–4:00 pm/.test(list), list.replace(/\n/g, ' '))
  await pic(w2, 'near-pc'); await pic(f2, 'near-phone')
  await f2.locator('[data-testid=week-offer]').click(); await f2.waitForTimeout(500); const sheet = f2.locator('[data-testid=fill-all-sheet]'); ok('…one button offers exactly those times', await sheet.count() === 1 && /Offer 2 times at once/.test(await sheet.innerText()) && /7(:00)?\s?[–-]\s?8:30/.test(await sheet.innerText()), (await sheet.innerText().catch(() => 'no sheet')).replace(/\n/g, ' ').slice(0, 260)); await f2.keyboard.press('Escape')
  await f2.locator('[data-testid=week-tile][data-state=part]:visible').first().click(); await f2.waitForTimeout(600); ok('…tapping a court opens that day', await f2.locator('[data-testid=week-hero]').count() === 0)
  ok('A manager sees the week and the open times, without offers', /Nearly full/.test(await hero(d2)) && await d2.locator('[data-testid=week-still-open]').count() === 1 && await d2.locator('[data-testid=week-offer]').count() === 0)
  // Quiet: a few games
  sql(`${R} delete from bookings where notes = 'full-week' and not (start_time = '${T(open0 + 720)}' and extract(dow from date) in (2, 4))`)
  for (const s of near) await s.ctx.close()
  const q = await Promise.all([go('owner', pc), go('owner', ph)]), [w3, f3] = q.map(s => s.page)
  ok('A quiet week: how much is booked, no list of open times', new RegExp(`${courts * 2} games`).test(await hero(f3)) && await f3.locator('[data-testid=week-still-open]').count() === 0)
  ok('…each booking shows its time in full, and opens its details', await fits(f3) && /^\d+:\d\d [ap]m$/.test((await f3.locator('[data-testid=week-chip]').first().innerText()).trim()))
  await pic(w3, 'quiet-pc'); await pic(f3, 'quiet-phone')
  await f3.locator('[data-testid=week-chip]').first().click(); ok('…with one tap', await f3.locator('[data-testid=booking-details]:visible').waitFor({ timeout: 6000 }).then(() => true).catch(() => false))
  ok('No page errors', [...all, ...near, ...q].every(s => s.errors.length === 0), [...all, ...near, ...q].flatMap(s => s.errors).join(' | ').slice(0, 300))
} finally { restore() }
await done(b)
