// Lessons end to end: the owner adds a coach in Club settings; a player picks the coach, a length, a day and a time,
// and pays the coach's price on the blue PAY button; the lesson holds a court; the coach can't be booked twice at once.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from bookings where coach_id in (select id from coaches where name = 'Test Coach'); delete from coaches where name = 'Test Coach'`)
clean()
const b = await chromium.launch()
try {
  const o = await open(b, 'owner'); const op = o.page
  await visit(op, `/admin/setup?venue=${CLUB}`)
  await op.click('[data-testid=setting-coaches]')
  await op.click('[data-testid=coach-add]')
  await op.fill('[data-testid=coach-name]', 'Test Coach'); await op.fill('[data-testid=coach-focus]', 'Beginners and juniors')
  await op.fill('[data-testid=coach-p60]', '90'); await op.fill('[data-testid=coach-p90]', '130')
  await op.locator('[data-testid=coach-sheet] button', { hasText: /^Sun$/ }).click()
  await op.locator('[data-testid=coach-sheet] select').nth(0).selectOption('07:00'); await op.locator('[data-testid=coach-sheet] select').nth(1).selectOption('21:00')
  await op.click('[data-testid=sheet-action]'); await op.waitForTimeout(1500)
  const coach = sql(`select id || '|' || price_60 || '|' || coalesce(price_30::text, '') from coaches where name = 'Test Coach'`).split('|')
  ok('Club settings: the owner adds a coach, with prices per length', coach[1] === '90.00' && coach[2] === '', coach.join(' '))
  ok('…and the coach shows in the list', /Test Coach/.test(await op.locator('[data-testid=coaches-settings]').innerText()))

  const a = await open(b, 'alice', { viewport: { width: 390, height: 844 } }); const p = a.page
  await visit(p, `/lessons?club=${CLUB}`)
  ok('Lessons: the coach is listed, from $90', /Test Coach[\s\S]*\$90/.test(await p.locator('[data-testid=lessons-list]').innerText()))
  await p.locator('[data-testid=lesson-coach]', { hasText: 'Test Coach' }).click()
  ok('Lengths: only the ones the coach offers (60 and 90 min)', await p.locator('[data-testid=lesson-length-30]').count() === 0 && await p.locator('[data-testid=lesson-length-90]').count() === 1)
  await p.locator('[data-testid=lesson-day]').nth(1).click()
  await p.waitForSelector('[data-testid=lesson-time], [data-testid=lesson-no-times]', { timeout: 15000 })
  const first = (await p.locator('[data-testid=lesson-time]').first().innerText()).trim()
  ok('Free times show for tomorrow', await p.locator('[data-testid=lesson-time]').count() > 3, first)
  await p.locator('[data-testid=lesson-time]').first().click(); await p.click('[data-testid=lesson-continue]')
  ok('Check and pay: $90.00 and the blue PAY button', (await p.textContent('[data-testid=lesson-total]')) === '$90.00' && /PAY\s*\$90\.00/.test(await p.locator('[data-testid=lesson-pay]').innerText()))
  await p.click('[data-testid=lesson-pay]')
  await p.waitForURL(/localhost:12111\/pay\//, { timeout: 20000 })
  ok('Checkout: the coach\'s price is charged', (await p.textContent('[data-testid=amount]')).startsWith('90.00'))
  const bk = sql(`select coalesce(court_id::text, '') || '|' || price_nzd || '|' || duration_minutes || '|' || status from bookings where coach_id = '${coach[0]}'`).split('|')
  ok('The lesson is a booking holding a court, 60 min, $90', bk[0] !== '' && bk[1] === '90.00' && bk[2] === '60' && bk[3] === 'confirmed', bk.join(' '))
  await p.click('[data-testid=pay]'); await p.waitForURL(/\/mybookings/, { timeout: 20000 })
  ok('Paid', sql(`select coalesce(stripe_payment_id, '') from bookings where coach_id = '${coach[0]}'`).startsWith('pi_test_'))
  await p.locator('main').getByText('Lesson with Test Coach').first().waitFor({ timeout: 15000 }).catch(() => {})
  ok('My bookings says it\'s a lesson with the coach', /Lesson with Test Coach/.test(await p.locator('main').innerText()))

  const n = await open(b, 'ben', { viewport: { width: 390, height: 844 } }); const q = n.page
  await visit(q, `/lessons?club=${CLUB}`)
  await q.locator('[data-testid=lesson-coach]', { hasText: 'Test Coach' }).click()
  await q.locator('[data-testid=lesson-day]').nth(1).click()
  await q.waitForSelector('[data-testid=lesson-time]', { timeout: 15000 })
  const benTimes = await q.locator('[data-testid=lesson-time]').allInnerTexts()
  ok('Another player: that time is gone (the coach is teaching)', !benTimes.map(t => t.trim()).includes(first), benTimes.slice(0, 4).join(', '))
  const day = sql(`select date from bookings where coach_id = '${coach[0]}'`), time = sql(`select to_char(start_time, 'HH24:MI') from bookings where coach_id = '${coach[0]}'`)
  const r = await q.evaluate(async ([c, d, t]) => { const x = await fetch('/api/lessons/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ coachId: c, date: d, time: t, minutes: 60 }) }); return x.status }, [coach[0], day, time])
  ok('…and booking it anyway is refused', r === 409, String(r))
  const r2 = await q.evaluate(async ([c, d]) => (await fetch('/api/lessons/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ coachId: c, date: d, time: '23:30', minutes: 60 }) })).status, [coach[0], day])
  ok('A time outside the coach\'s hours is refused', r2 === 409, String(r2))
  const d = await open(b, 'desk')
  const wk = { mon: { open: '09:00', close: '12:00' }, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null }
  const r3 = await d.page.evaluate(async ([c, w]) => (await fetch('/api/admin/coaches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, name: 'Manager Added', price60: 10, hours: w }) })).status, [CLUB, wk])
  ok('A manager can add a coach with a price', r3 === 200 && sql(`select coalesce(price_60::text, 'none') from coaches where name = 'Manager Added'`) === '10.00', String(r3))
  sql(`insert into coaches (venue_slug, name, hours, active) values ('${CLUB}', 'No Price Coach', '${JSON.stringify(wk)}', true)`)
  await visit(a.page, '/lessons')
  ok('Players don\'t see a coach without a price', !(await a.page.locator('main').innerText()).includes('No Price Coach'))
  sql(`delete from coaches where name in ('Manager Added', 'No Price Coach')`)
  ok('Errors: none', [o, a, n].every(x => x.errors.length === 0), [o, a, n].flatMap(x => x.errors).join(' | '))
} finally { clean() }
await done(b)
