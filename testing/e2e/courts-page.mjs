// The Courts page, the same for an investor and a manager: a row for each court, a pop-up with its prices, and opening
// hours as a picture. Real changes, checked in the database, on a phone and a computer.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const before = JSON.parse(sql(`select json_agg(json_build_object('id', id, 'name', name, 'p', price_per_hour, 'k', price_per_hour_peak, 'i', is_indoor, 'a', is_active, 't', type, 'd', description)) from courts where venue_slug = '${CLUB}'`))
const hoursWas = sql(`select coalesce(hours::text, '') from venue_settings where venue_slug = '${CLUB}'`)
const benWas = sql(`select role || '|' || coalesce(managed_venue_slug, '') from profiles where id = '${PEOPLE.ben.id}'`).split('|')
const price = n => sql(`select price_per_hour::float || '|' || coalesce(price_per_hour_peak::float::text, '-') from courts where venue_slug = '${CLUB}' and name = '${n}'`)
const notes = () => Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type = 'price_change'`))
const b = await chromium.launch()
const PHONE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
try {
  sql(`update profiles set role = 'admin', managed_venue_slug = '${CLUB}' where id = '${PEOPLE.ben.id}'; delete from notifications where type = 'price_change'; update venue_settings set hours = null where venue_slug = '${CLUB}'`)
  const d = await open(b, 'desk', PHONE), p = d.page
  const row = n => p.locator('[data-testid=court-row]', { hasText: n }), save = async () => { await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(1500) }
  await visit(p, '/admin/setup')
  ok('Manager on a phone: a row for each court', await p.locator('[data-testid=court-row]').count() === before.length)
  ok('…nothing wider than the phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  ok('…and no takings shown', !/this week, \$/.test(await p.innerText('[data-testid=courts-page]')))
  ok('Hours never saved: says To do', await p.isVisible('[data-testid=hours-todo]'))

  // One court's price, with the + and − buttons.
  await row('Court 1').click()
  await p.click('[aria-label="Off-peak, an hour: more"]'); await p.click('[aria-label="Peak, an hour: more"]')
  const wasOther = price('Court 2'); await save()
  ok('+ puts each price up $5, on that court only', price('Court 1') === '75|85' && price('Court 2') === wasOther, `${price('Court 1')} ${price('Court 2')}`)
  ok('…the row shows the new price', /\$75/.test(await row('Court 1').innerText()))
  ok('…and the investor gets one note', notes() === 1)

  // The same prices everywhere.
  await row('Court 1').click(); await p.fill('[data-testid=court-price]', '68'); await p.click('[data-testid=court-every]'); await save()
  ok('"Use these prices for all" prices every court', before.every(c => price(c.name) === '68|85'), before.map(c => price(c.name)).join(' '))
  ok('…with one note, not one for each court', notes() === 2 && /every court/i.test(sql(`select message from notifications where user_id = '${PEOPLE.ben.id}' and type = 'price_change' order by created_at desc limit 1`)))

  // Without a peak price; a silly one is refused.
  await row('Court 2').click(); await p.fill('[data-testid=court-peak]', ''); await save()
  ok('An empty peak price charges the same all day', price('Court 2') === '68|-', price('Court 2'))
  await row('Court 2').click(); await p.fill('[data-testid=court-price]', '')
  ok("A court can't be saved without a price", await p.isDisabled('[data-testid=sheet-action]'))
  await p.keyboard.press('Escape')

  // Indoor or outdoor, and closing one that has nothing booked.
  const free = sql(`select name from courts c where venue_slug = '${CLUB}' and not exists (select 1 from bookings b where b.court_id = c.id and b.date >= current_date - 1) order by name desc limit 1`)
  if (free) {
    const inWas = sql(`select is_indoor from courts where venue_slug = '${CLUB}' and name = '${free}'`)
    await row(free).click(); await p.click(`[data-testid=court-${inWas === 't' ? 'outdoor' : 'indoor'}]`); await p.click('[data-testid=court-sheet] [aria-label="Open for booking"]'); await save()
    ok('A court can be closed for repairs and moved outdoors', sql(`select is_active || '|' || is_indoor from courts where venue_slug = '${CLUB}' and name = '${free}'`) === `false|${inWas === 't' ? 'false' : 'true'}`)
    ok('…it stays in the list, marked closed', await row(free).getAttribute('data-open') === 'no' && /Closed/.test(await row(free).innerText()))
  } else ok('A court with nothing booked to close', false, 'none free')
  const busy = sql(`select c.name from courts c join bookings b on b.court_id = c.id where c.venue_slug = '${CLUB}' and c.is_active and b.date > current_date and b.status in ('pending','confirmed') limit 1`)
  if (busy) {
    await row(busy).click(); await p.click('[data-testid=court-sheet] [aria-label="Open for booking"]'); await p.click('[data-testid=sheet-action]')
    await p.locator('[role=status]', { hasText: /coming up/ }).first().waitFor({ timeout: 15000 }).catch(() => {})
    ok("A court with games coming up can't be closed, and it says why", sql(`select is_active from courts where venue_slug = '${CLUB}' and name = '${busy}'`) === 't' && /game|booking/i.test(await p.locator('[role=status]').allInnerTexts().then(t => t.join(' '))))
    await p.keyboard.press('Escape')
  }

  // Opening hours: the weekend different.
  await visit(p, '/admin/setup'); await p.click('[data-testid=change-hours]'); await p.click('[data-testid=hours-weekend]')
  const seg = await p.evaluate(() => [...document.querySelectorAll('[data-testid=hours-sheet] .wh-seg')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent))
  ok('The three choices fit on a small phone', seg.length === 0, seg.join(' '))
  await p.getByLabel('Saturday and Sunday opens').selectOption('08:00'); await p.getByLabel('Saturday and Sunday closes').selectOption('20:00'); await save()
  const h = JSON.parse(sql(`select hours from venue_settings where venue_slug = '${CLUB}'`))
  ok('Weekend hours save for both days, weekdays stay', h.sat.open === '08:00' && h.sun.close === '20:00' && h.mon.open === '07:00' && h.fri.close === '22:00', JSON.stringify(h))
  ok('…the To do goes, and the picture has a bar for each', await p.locator('[data-testid=hours-todo]').count() === 0 && await p.locator('[data-testid=hours-row]').count() === 2)
  await p.click('[data-testid=change-hours]')
  ok('It opens again the way it was set', await p.locator('[data-testid=hours-weekend]').getAttribute('aria-checked') === 'true')
  await p.click('[data-testid=hours-each]'); ok('Each day has its own row', await p.locator('[data-testid=hours-group]').count() === 7)
  await p.keyboard.press('Escape')

  // The investor's page, from Club settings, with a way back.
  const o = await open(b, 'owner', PHONE)
  await visit(o.page, `/admin/setup?venue=${CLUB}`); await o.page.click('[data-testid=setting-courts]'); await o.page.waitForSelector('[data-testid=courts-page]', { timeout: 10000 })
  ok('Investor: Club settings opens the same Courts page', new URL(o.page.url()).pathname === '/admin/courts')
  await o.page.click('[data-testid=top-back]'); await o.page.waitForSelector('[data-testid=settings-board]', { timeout: 10000 }).catch(() => {})
  ok('…and Back returns to Club settings', new URL(o.page.url()).pathname === '/admin/setup')
  const noteCount = notes(); await visit(o.page, `/admin/courts?venue=${CLUB}`)
  await o.page.locator('[data-testid=court-row]').first().click(); ok("…with no line about notes to the investor", !/investor gets a note/.test(await o.page.innerText('[data-testid=court-sheet]')))
  ok('…opening a court changes nothing', notes() === noteCount)

  const a = await open(b, 'alice', PHONE); await visit(a.page, '/admin/courts')
  ok("A player can't open it", await a.page.locator('[data-testid=courts-page]').count() === 0)
  ok('…or change a price', await a.page.evaluate(async id => (await fetch('/api/admin/courts/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ courtId: id, pricePerHour: 1, pricePerHourPeak: 1, everyCourt: true }) })).status, before[0].id) === 403)
  ok('No page errors', [d, o, a].every(x => x.errors.length === 0), [...d.errors, ...o.errors, ...a.errors].join(' | '))
} finally {
  const q = v => v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`
  for (const c of before) sql(`update courts set price_per_hour = ${c.p}, price_per_hour_peak = ${c.k ?? 'null'}, is_indoor = ${c.i}, is_active = ${c.a}, type = ${q(c.t)}, description = ${q(c.d)} where id = '${c.id}'`)
  sql(`update venue_settings set hours = ${hoursWas ? q(hoursWas) : 'null'} where venue_slug = '${CLUB}'; delete from notifications where type = 'price_change'; update profiles set role = '${benWas[0]}', managed_venue_slug = ${q(benWas[1] || null)} where id = '${PEOPLE.ben.id}'`)
}
await done(b)
