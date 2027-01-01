// The eight pop-ups that used to be hand-made now share the app's one pop-up: each opens on an iPhone SE with a
// heading, a Close button and its buttons on the screen, and each still does its job. PICS=1 also prints a picture of each.
import { chromium, open, visit, ok, done, PEOPLE, BASE, showDate } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna', V = `venue=${CLUB}`, T = `(now() at time zone 'Pacific/Auckland')::date`, { alice, ben, cara } = PEOPLE, R = 'set session_replication_role = replica;'
const courts = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name`).split('\n')
const book = (who, court, plus, from, to, mins, extra = {}) => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes${Object.keys(extra).map(k => ', ' + k).join('')}) values ('${who}', '${court}', ${T} + ${plus}, '${from}', '${to}', ${mins}, 'confirmed', 60, 'card', 'popups'${Object.values(extra).map(v => `, ${v}`).join('')}) returning id`)
const openGame = (booking, host, court, plus, from, to, min, max) => sql(`${R} insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes) values ('${booking}', '${host}', '${CLUB}', '${court}', ${T} + ${plus}, '${from}', '${to}', 'public', 'casual', ${min}, ${max}, 4, 'popups') returning id`)
const was = sql(`select coalesce(skill_rating::text, 'null') || '|' || membership_tier from profiles where id = '${alice.id}'`).split('|')
const wipe = () => sql(`${R} delete from waitlist where user_id = '${alice.id}'; delete from open_match_players where match_id in (select id from open_matches where notes = 'popups'); delete from open_matches where notes = 'popups'; delete from booking_splits where booking_id in (select id from bookings where notes = 'popups'); delete from bookings where notes = 'popups'; delete from regulars where court_type = 'popups'; update profiles set skill_rating = ${was[0]}, membership_tier = '${was[1]}' where id = '${alice.id}'; update profiles set role = 'member' where id = '${cara.id}'`)
wipe()
const day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`)
const phone = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, colorScheme: 'dark', timezoneId: 'Pacific/Auckland', deviceScaleFactor: process.env.PICS ? 2 : 1 }
const look = async (p, name, id, words) => {
  const x = p.locator(`[data-testid=${id}]:visible`); await x.waitFor({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(450)
  const f = await x.evaluate(e => { const r = e.getBoundingClientRect(), b = [...e.querySelectorAll('[data-testid^=sheet-]')].map(y => y.getBoundingClientRect()); const caps = [...e.querySelectorAll('*')].filter(y => y.offsetWidth && !y.closest('button') && getComputedStyle(y).textTransform === 'uppercase' && y.textContent.trim().length > 3).map(y => y.textContent.trim().slice(0, 20)); return { caps, close: !!e.querySelector('[aria-label=Close]'), wide: e.scrollWidth <= e.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth, buttons: b.length > 0 && b.every(y => y.bottom <= innerHeight + 1 && y.top > r.top && y.height >= 44 && e.contains(document.elementFromPoint(y.left + y.width / 2, y.bottom - 6))), name: e.getAttribute('aria-label'), text: e.innerText } }).catch(e => ({ err: String(e).slice(0, 120) }))
  ok(`${name}: opens, fits, with a Close button and its buttons on the screen with nothing over them`, f.close && f.wide && f.buttons && !!f.name, JSON.stringify(f).slice(0, 300))
  ok(`${name}: says what it is`, words.every(w => w.test(f.text ?? '')), (f.text ?? '').replace(/\n/g, ' ').slice(0, 260))
  ok(`${name}: no headings in capitals`, f.caps.length === 0, f.caps.join(' | '))
  if (process.env.PICS) console.log('PIC|' + name + '|' + (await p.screenshot()).toString('base64'))
  return x
}
const plan = sql(`select membership_tier from (values ('club'), ('pro')) v(membership_tier) limit 1`)
const b = await chromium.launch(), errs = []
const who = async (w, o = phone) => { const s = await open(b, w, o); errs.push(s.errors); return s.page }
try {
  sql(`update profiles set skill_rating = 2.5, membership_tier = '${plan}' where id = '${alice.id}'`)
  // Two weekdays in a row at the same price, whatever today is: an unpaid game can't move to a dearer day (a Saturday).
  const M = [6, 7, 8, 9].find(n => [1, 2, 3, 4].includes(new Date(`${day(n)}T12:00:00Z`).getUTCDay()))
  const moving = book(alice.id, courts[0], M, '09:00', '10:00', 60), taken = book(ben.id, courts[0], 1, '10:00', '11:00', 60)
  const reg = sql(`insert into regulars (user_id, venue_slug, court_type, start_time, duration_minutes, start_date, weeks) values ('${alice.id}', '${CLUB}', 'popups', '14:00', 60, ${T} + 3, 4) returning id`)
  const weeks = [0, 1, 2, 3].map(i => book(alice.id, courts[1], 3 + i * 7, '14:00', '15:00', 60, { regular_id: `'${reg}'`, stripe_payment_id: i ? 'null' : `'pi_popups'` }))
  courts.forEach(c => book(ben.id, c, 5, '15:00', '16:00', 60))
  const shared = book(cara.id, courts[0], 0, '21:00', '22:00', 60), game = openGame(shared, cara.id, courts[0], 0, '21:00', '22:00', 2, 4)
  sql(`${R} insert into open_match_players (match_id, player_id, status) values ('${game}', '${alice.id}', 'accepted'), ('${game}', '${cara.id}', 'accepted'); insert into booking_splits (booking_id, user_id, amount_nzd, status) values ('${shared}', '${ben.id}', 20, 'pending')`)
  const hard = book(ben.id, courts[2], 8, '11:00', '12:00', 60), hardGame = openGame(hard, ben.id, courts[2], 8, '11:00', '12:00', 5, 6)

  await Promise.all([
    (async () => { // 1 Booking details
      const p = await who('desk'); await visit(p, `/admin?tab=board&${V}`); await p.getByRole('button', { name: 'week', exact: true }).click()
      await p.locator('main [title^="Click to view players"]', { hasText: 'Cara' }).filter({ hasText: '9:00' }).last().evaluate(e => e.click())
      const x = await look(p, 'Booking details', 'booking-details', [/9:00/, /Ben Friend/, /Sharing the cost/, /To pay/])
      ok('Booking details: three people, each once, a dot each', await x.locator('[data-testid=roster-list] [data-dot]').count() === 3 && (await x.innerText()).match(/Cara/g)?.length === 1)
      await x.locator('[data-testid=roster-swap]').first().click(); ok('…Swap opens a search', await x.locator('input[placeholder^="Search"]').count() === 1)
      await x.locator('[data-testid=sheet-cancel]').click(); await p.waitForTimeout(300); ok('…Done closes it', await x.count() === 0)
      const w = await who('desk', { viewport: { width: 1440, height: 640 }, timezoneId: 'Pacific/Auckland' }); await visit(w, `/admin?tab=board&${V}`); await w.getByRole('button', { name: 'week', exact: true }).click(); await w.locator('main [title^="Click to view players"]', { hasText: 'Cara' }).filter({ hasText: '9:00' }).last().evaluate(e => e.click()); await w.waitForTimeout(900)
      ok('…on a computer it still opens beside the board, not over it', await w.locator('[data-testid=booking-details]:visible').count() === 1 && await w.locator('.fixed.inset-0:visible').count() === 0 && await w.locator('[data-testid=roster-list]:visible .truncate').evaluateAll(e => e.every(x => x.scrollWidth <= x.clientWidth + 1)))
      await w.mouse.move(500, 400); await w.evaluate(() => scrollTo(0, 0)); await w.mouse.wheel(0, 300); await w.waitForTimeout(400); if (process.env.PROOF) { await w.evaluate(() => scrollTo(0, 0)); await w.addStyleTag({ content: 'html:has(.fixed.inset-0:not(.md\\:hidden, .lg\\:hidden)) { overflow: hidden !important; }' }); await w.mouse.wheel(0, 300); await w.waitForTimeout(400) }
      ok('…and the page behind still scrolls there', await w.evaluate(() => scrollY) > 50, await w.evaluate(() => `${scrollY} of ${document.documentElement.scrollHeight - innerHeight}`))
      if (process.env.PICS) console.log('PIC|Computer|' + (await w.screenshot()).toString('base64'))
    })(),
    (async () => { // 2 Move a booking
      const p = await who('alice'); await visit(p, `/mybookings?open=${moving}`); await p.waitForTimeout(700)
      if (!await p.locator('[data-testid=booking-reschedule]:visible').count()) await p.locator('[data-testid=booking-row]', { hasText: /9:00/ }).first().click().catch(() => {})
      await p.locator('[data-testid=booking-reschedule]').first().click(); await p.waitForTimeout(700)
      const x = p.locator('[data-testid=change-booking]'); await x.locator('[data-testid=change-row]').first().waitFor()
      ok('Change: its own spot can\'t be picked', await x.locator('[data-start="09:00"] [data-testid=change-court]').first().isDisabled())
      await x.locator('[data-start="12:00"] [data-testid=change-court]').nth(1).click()
      await look(p, 'Change a booking', 'change-booking', [/Tap a court to move it/, /More days/, /Court 2, 12:00 pm/])
      await x.locator('input[type=date]').fill(day(M + 4)); await p.waitForTimeout(700); ok('…any other day, through the calendar', !/More days/.test(await x.innerText()))
      await x.locator('[data-testid=change-day]').nth(1).click(); await p.waitForTimeout(900); await x.locator('[data-start="12:30"] [data-testid=change-court]').first().click(); await x.locator('[data-testid=sheet-action]').click()
      const more = p.locator('[data-testid=change-money] [data-testid=sheet-action]'); await p.waitForTimeout(900); if (await more.count()) { await more.click(); await p.waitForTimeout(1200) }
      ok('…and it moves the booking', sql(`select to_char(date, 'YYYY-MM-DD') || ' ' || left(start_time::text, 5) from bookings where id = '${moving}'`) === `${day(M + 1)} 12:30`, sql(`select date || ' ' || start_time from bookings where id = '${moving}'`))
    })(),
    (async () => { // 3 Skip a week
      const p = await who('alice'); await visit(p, '/mybookings'); await p.locator(`#booking-${weeks[0]} [data-testid=booking-row]`).click(); const card = p.locator('[data-testid=regular-series]', { hasText: /2:00 pm/ }).first()
      await card.getByText('Skip a week').click()
      const x = p.locator('[data-testid=skip-week]'); await x.locator('[data-testid=sheet-action]').evaluate(e => e.click()); await p.waitForTimeout(200); ok('Skip: nothing happens until a week is picked', await x.count() === 1)
      await x.locator('[data-testid=skip-week-row]').nth(1).click()
      await look(p, 'Skip a week', 'skip-week', [/Skip a week/, /Paid/, /Not paid yet/, /Skip \w{3},? \d+/])
      await x.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(700)
      const sure = p.locator('[data-testid=sheet-action]:visible'); if (await sure.count()) await sure.last().click(); await p.waitForTimeout(1800)
      ok('…only the picked week is skipped', weeks.map(i => sql(`select status from bookings where id = '${i}'`)).join() === 'confirmed,cancelled,confirmed,confirmed', weeks.map(i => sql(`select status from bookings where id = '${i}'`)).join())
    })(),
    (async () => { // 4 Waiting list
      const p = await who('alice'); await visit(p, `/book?${V}`); const tile = await showDate(p, day(5)); await tile.click(); await p.waitForTimeout(500)
      await p.locator('main button:visible', { hasText: '60 min' }).first().click(); await p.waitForTimeout(700)
      const full = p.locator('button[aria-label^="3:00 pm is full"]'); if (!await full.count()) console.log('SEEN ' + (await p.locator('main').innerText()).replace(/\n+/g, ' / ').slice(0, 900))
      await full.click({ timeout: 6000 })
      const x = await look(p, 'Waiting list', 'wait-sheet', [/Tell me if 3:00 pm opens up/, /Any court/])
      await x.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1500)
      ok('…Tell me puts you on the list', sql(`select count(*) from waitlist where user_id = '${alice.id}' and status = 'waiting'`) === '1')
      await p.locator('button[aria-label^="3:00 pm, you are waiting"]').click(); await p.waitForTimeout(400); ok('…tapped again: You\'re on the list', /You're on the list/.test(await x.innerText()))
      await x.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1500); ok('…Stop waiting takes you off', sql(`select count(*) from waitlist where user_id = '${alice.id}' and status = 'waiting'`) === '0')
    })(),
    (async () => { // 5 and 6 Team
      const p = await who('owner'); await visit(p, `/admin/team?${V}`); const role = () => sql(`select role from profiles where id = '${cara.id}'`)
      await p.locator('[data-testid=team-add-someone]').click(); await p.locator('[data-testid=way-find]').click(); let x = p.locator('[data-testid=team-add]'); await x.locator('input').fill('cara'); await x.locator('[data-testid=team-found]').first().waitFor({ timeout: 8000 })
      await look(p, 'Add a team member', 'team-add', [/Add a team member/, /Cara/, /cancel/i])
      await x.locator('[data-testid=team-found]').first().click(); await p.waitForTimeout(300); ok('…then the role, and a button saying who and what', /Add Cara as Manager/.test(await x.locator('[data-testid=sheet-action]').innerText()))
      await x.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1800); ok('…and they are on the team', role() === 'staff')
      await visit(p, `/admin/team?${V}`); await p.locator('main button:visible', { hasText: 'Cara' }).first().click()
      x = await look(p, 'A team member', 'team-edit', [/Cara/, /Manager/, /Remove from team/])
      await x.locator('[role=radio]', { hasText: 'Investor' }).first().click(); await x.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1800); ok('…Save changes their role', role() === 'admin', role())
      await visit(p, `/admin/team?${V}`); await p.locator('main button:visible', { hasText: 'Cara' }).first().click(); await p.waitForTimeout(400); await x.getByText('Remove from team').click(); ok('…Remove asks first', /become a regular player/.test(await x.innerText()) && role() === 'admin')
      await x.getByRole('button', { name: 'Remove', exact: true }).click(); await p.waitForTimeout(1800); ok('…then removes them', role() === 'member', role())
    })(),
    (async () => { // 7 After an upgrade
      const p = await who('alice'); await p.goto(BASE + '/membership?payment=success', { waitUntil: 'networkidle' })
      const x = await look(p, 'After an upgrade', 'plan-welcome', [/Welcome to/, /Book a court/]); await x.locator('[data-testid=sheet-action]').click(); await p.waitForURL(u => u.pathname === '/book', { timeout: 10000 }).catch(() => {}); ok('…Book a court goes to booking', new URL(p.url()).pathname === '/book')
    })(),
    (async () => { // 8 A game outside your level
      const p = await who('alice'); await visit(p, '/find-a-game'); const join = p.locator('main button:visible', { hasText: /^(Ask to join|Request to join|Join)/ }), n = await join.count()
      for (let i = 0; i < n && !await p.locator('[data-testid=level-warning]').count(); i++) { await join.nth(i).click(); await p.waitForTimeout(500) }
      const x = await look(p, 'Outside your level', 'level-warning', [/above your level/, /This game/, /You/, /Show me closer games/, /Ask to join anyway/])
      await x.locator('[aria-label=Close]').click(); await p.waitForTimeout(300); ok('…Close asks nobody', sql(`select count(*) from open_match_players where match_id = '${hardGame}'`) === '0')
      for (let i = 0; i < n && !await x.count(); i++) { await join.nth(i).click(); await p.waitForTimeout(500) }
      await x.locator('[data-testid=sheet-cancel]').click(); await p.waitForTimeout(1500); ok('…Ask to join anyway asks', sql(`select status from open_match_players where match_id = '${hardGame}' and player_id = '${alice.id}'`) === 'pending')
    })(),
  ].map(x => x.catch(e => ok('Ran to the end', false, String(e).slice(0, 300)))))
  ok('No page errors', errs.flat().length === 0, errs.flat().join(' | ').slice(0, 300))
} finally { wipe() }
await done(b)
