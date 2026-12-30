// The polish pass: a Back button on phone pages opened from More; every club page opens on the same club (the one last
// picked, else your own); court tiles never cut a name off; utilisation never reads 0% beside real bookings; and Best
// slots to fill has its blue card with how full the week is, and Fill all sends one message for every time.
import { chromium, open, visit, ok, done, BASE, PEOPLE, pickDay } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from court_offers where venue_slug = '${CLUB}'; delete from notifications where type = 'court_offer'`)
clean()
const phone = { viewport: { width: 390, height: 844 } }
const b = await chromium.launch()
try {
  // ── Back on a phone ──
  const o = await open(b, 'owner', phone); const p = o.page
  await visit(p, '/admin/money')
  ok('Phone, Your money (a bottom tab): no Back button', await p.locator('[data-testid=top-back]').count() === 0)
  await visit(p, '/admin/report')
  ok('Phone, Monthly report (from Money): a Back button, and More shows as where you are', await p.locator('[data-testid=top-back]').isVisible() && (await p.locator('[data-testid=tab-more]').getAttribute('aria-current')) === 'page')
  await p.click('[data-testid=top-back]'); await p.waitForURL(u => new URL(u).pathname === '/admin/money', { timeout: 10000 }).catch(() => {})
  ok('Back goes back', new URL(p.url()).pathname === '/admin/money', p.url())
  const a = await open(b, 'alice', phone)
  await visit(a.page, '/membership')
  ok('Player, Membership (from More): a Back button', await a.page.locator('[data-testid=top-back]').isVisible())
  await visit(a.page, '/home')
  ok('Player, Home: none', await a.page.locator('[data-testid=top-back]').count() === 0)

  // ── One club on every page ──
  const club = async (pg, path) => { await visit(pg, path); return (await pg.locator('[data-testid=club-picker]').first().textContent().catch(() => '')) ?? '' }
  const pages = ['/admin/today', '/admin?tab=board', '/admin/setup', '/admin/report', '/admin/suggestions', '/players']
  const seen = []
  for (const path of pages) seen.push(await club(p, path))
  ok('Every club page opens on your own club (Takapuna)', seen.every(t => /Takapuna/.test(t)), seen.map(t => t.slice(0, 22)).join(' | '))
  await p.context().addCookies([{ name: 'pm_admin_club', value: 'auckland-albany', url: BASE }])
  const picked = []
  for (const path of pages) picked.push(await club(p, path))
  ok('…and on the club you last picked, everywhere', picked.every(t => /Albany/.test(t)), picked.map(t => t.slice(0, 22)).join(' | '))
  await visit(p, '/admin/today')
  await p.click('[data-testid=club-picker]')
  const link = p.locator('[data-testid=picker-club-auckland-takapuna]')
  if (await link.count()) { await link.first().click(); await p.waitForTimeout(800) }
  const cookie = (await p.context().cookies()).find(c => c.name === 'pm_admin_club')?.value
  ok('Picking a club remembers it', cookie === CLUB || (await link.count()) === 0, String(cookie))
  await p.context().clearCookies({ name: 'pm_admin_club' }).catch(async () => { await p.context().addCookies([{ name: 'pm_admin_club', value: CLUB, url: BASE }]) })

  // ── Court tiles on a small phone ──
  const s = await open(b, 'alice', { viewport: { width: 375, height: 667 } }); const sp = s.page
  await visit(sp, '/book')
  await pickDay(sp, 2); await sp.locator('[data-testid=length-dial]').nth(1).click()
  await sp.getByRole('button', { name: /^10:00 am/ }).click(); await sp.waitForSelector('[data-testid=court-picker]')
  const tiles = await sp.locator('[data-testid^=court-tile-]').evaluateAll(els => els.map(e => ({ t: e.innerText.replace(/\s+/g, ' '), cut: [...e.querySelectorAll('*')].some(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow === 'ellipsis') })))
  ok('Court tiles: nothing cut off', tiles.length > 0 && tiles.every(x => !x.cut && !/…/.test(x.t)), JSON.stringify(tiles))
  ok('…the number, then the kind of court, Free or Taken (no "Court 1" repeating the number)', tiles.every(x => /^\d+ (Free|Taken|Glass-backed|Open-sided|Doubles|Singles)$/.test(x.t.trim().replace(/ at .*/, ''))), tiles.map(x => x.t).join(' | '))

  // ── Analytics utilisation ──
  await visit(p, `/admin?tab=analytics&venue=${CLUB}`)
  const bookings = Number((await p.innerText('[data-testid=busy-bookings-value]')).replace(/,/g, '')), fullNow = await p.innerText('[data-testid=busy-full-value]')
  ok('Courts full never says 0% beside real bookings', !(bookings > 0 && fullNow === '0%'), fullNow)

  // ── Best slots to fill ──
  const best = p.locator('[data-testid=best-slots]')
  await best.scrollIntoViewIfNeeded()
  ok('Fill these first: three times, with the rest one tap away', await p.locator('[data-testid=best-slot-row]').count() === 3)
  await p.click('[data-testid=see-all-fill]')
  const hero = await p.locator('[data-testid=fill-sheet]').innerText()
  ok('See all: still to sell, empty hours, how full the week is', /Still to sell\s+\$[\d,]+/.test(hero) && /Empty hours\s+\d+/.test(hero) && /Booked\s+\d+%/.test(hero), hero.slice(0, 200).replace(/\s+/g, ' '))
  const times = await p.locator('[data-testid=best-slot-row]').allInnerTexts()
  ok('Times written short (5–6 pm), not 5:00–6:00 pm', times.length > 0 && times.every(t => !/:00–/.test(t) && /\d(–| am–| pm–)\d/.test(t)), times[0])
  const fillBtn = await p.locator('[data-testid=fill-it]').first().boundingBox()
  ok('Fill it is easy to tap, and not wide', !!fillBtn && fillBtn.height >= 44 && fillBtn.width <= 90, JSON.stringify(fillBtn))
  const n = Number(((await p.innerText('[data-testid=sheet-action]')).match(/Offer the best (\d)/) ?? [])[1] ?? 0)
  await p.click('[data-testid=sheet-action]')
  await p.waitForSelector('[data-testid=fill-all-sheet]')
  await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(3000)
  const offers = Number(sql(`select count(*) from court_offers where venue_slug = '${CLUB}' and status = 'active'`))
  ok(`Fill all: ${n} offers made`, offers === n, String(offers))
  const perPerson = sql(`select max(c) || '|' || count(*) from (select user_id, count(*) c from notifications where type = 'court_offer' group by user_id) x`).split('|')
  ok('…and each player gets one message, not one per time', perPerson[0] === '1' && Number(perPerson[1]) > 0, perPerson.join('|'))
  ok('…listing every time', sql(`select message from notifications where type = 'court_offer' limit 1`).split(', ').length >= n && n > 1, sql(`select message from notifications where type = 'court_offer' limit 1`))
  const r = await a.page.evaluate(async c => (await fetch('/api/admin/offers/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, percent: 20, windows: [{ date: '2030-01-01', startTime: '10:00', endTime: '11:00' }] }) })).status, CLUB)
  ok('A player cannot send offers', r === 403, String(r))

  // ── Today's "unpaid shares" row goes straight to who owes ──
  const owedBk = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
    select '${PEOPLE.ben.id}', id, current_date + 5, '19:00', '20:00', 60, 'confirmed', 80, 'card', 'polish-owed', 'pi_polish_owed' from courts where venue_slug = '${CLUB}' and name = 'Court 2' limit 1 returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
  sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${owedBk}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}', 40, 'pending')`)
  await visit(p, `/admin/today?venue=${CLUB}`)
  // Tapping it lists who owes right there: name, game, how long ago, and a Remind button.
  const unpaidRow = p.locator('[data-testid=unpaid-row]').first()
  if (await unpaidRow.count()) {
    await unpaidRow.click()
    await p.waitForSelector('[data-testid=unpaid-list]', { timeout: 8000 }).catch(() => {})
    const lines = await p.locator('[data-testid=unpaid-line]').allInnerTexts()
    const games = await p.locator('[data-testid=unpaid-game]').allInnerTexts()
    ok('Unpaid shares row opens the list of who owes, grouped by game, right on Today', games.some(t => /Cara/.test(t) && /Court 2/.test(t) && /\$40\.00/.test(t) && /joined/.test(t)), games.slice(0, 3).join(' | ').replace(/\s+/g, ' '))
    const caraLine = p.locator('[data-testid=unpaid-line]', { hasText: 'Cara' }).first()
    await caraLine.locator('[data-testid=unpaid-remind]').click()
    await caraLine.locator('[data-testid=unpaid-reminded]').waitFor({ timeout: 8000 }).catch(() => {})
    ok('…and Remind sends a reminder from the list', await caraLine.locator('[data-testid=unpaid-reminded]').count() === 1)
    // Grouped by game: the game card carries its pay-by time, the total sits at the top, and a toast says who was told.
    const game = p.locator('[data-testid=unpaid-game]', { has: caraLine }).first()
    const payBy = await game.locator('[data-testid=unpaid-payby]').innerText().catch(() => '')
    ok('Each game shows when its shares must be paid by', /^(Pay by |Overdue|Pay before play)/.test(payBy.trim()), payBy)
    ok('The pop-up shows the total owed at the top', /\$\d/.test(await p.locator('[data-testid=unpaid-total]').innerText().catch(() => '')))
    const said = await p.locator('[role=status]').allInnerTexts().catch(() => [])
    ok('Remind says who was told', said.some(t => /Cara has been reminded/.test(t)), said.join(' | '))
    ok('Remind all is there for the rest', await p.locator('[data-testid=unpaid-remind-all]').count() === 1)
    await p.click('[data-testid=unpaid-close]')
    // When the person tapping Remind made the booking, they don't get a copy of their own nudge.
    const ownBk = sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
      select '${PEOPLE.owner.id}', id, current_date + 6, '19:00', '20:00', 60, 'confirmed', 80, 'card', 'polish-owed', 'pi_polish_owed2' from courts where venue_slug = '${CLUB}' and name = 'Court 3' limit 1 returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l.trim()))?.trim()
    const ownSplit = sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${ownBk}', '${PEOPLE.owner.id}', '${PEOPLE.cara.id}', 40, 'pending') returning id`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l.trim()))?.trim()
    const before = Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.owner.id}' and type like 'split_reminder%'`))
    const r = await p.evaluate(async id => (await fetch('/api/admin/remind-shares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })).json(), ownSplit)
    const after = Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.owner.id}' and type like 'split_reminder%'`))
    ok('Reminding a friend on your own booking reaches only the friend', r.told === 1 && after === before && !/copy/.test(r.summary ?? ''), JSON.stringify(r))
    // A manager who doesn't see money gets the same list, with no amounts and no Remind.
    const seesWas = sql(`select coalesce(sees_money::text, 'false') from profiles where id = '${PEOPLE.desk.id}'`)
    sql(`update profiles set sees_money = false where id = '${PEOPLE.desk.id}'`)
    const dk = await open(b, 'desk', { viewport: { width: 390, height: 844 } })
    await visit(dk.page, `/admin/today?venue=${CLUB}`)
    await dk.page.locator('[data-testid=unpaid-row]').first().click().catch(() => {})
    await dk.page.waitForSelector('[data-testid=unpaid-list]', { timeout: 8000 }).catch(() => {})
    const deskLines = await dk.page.locator('[data-testid=unpaid-line]').allInnerTexts()
    ok('A manager sees who owes too (on a phone), with no amounts and no Remind', deskLines.some(t => /Cara/.test(t)) && deskLines.every(t => !/\$\d/.test(t)) && await dk.page.locator('[data-testid=unpaid-remind]').count() === 0, deskLines.slice(0, 3).join(' | ').replace(/\s+/g, ' '))
    await dk.ctx.close()
    sql(`update profiles set sees_money = ${seesWas === 'true'} where id = '${PEOPLE.desk.id}'`)
  } else ok('Unpaid shares row shows on Today', false)
} finally {
  sql(`delete from booking_splits where booking_id in (select id from bookings where notes = 'polish-owed'); delete from bookings where notes = 'polish-owed'`)
  clean()
}
await done(b)
