// Busy times and Takings: the hour picture and the totals checked against the database, one set of dates for both, the
// rows that open, and the three downloads, on a phone and a computer.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const T = `(now() at time zone 'Pacific/Auckland')::date`, clean = () => sql(`set session_replication_role = replica; delete from booking_splits where booking_id in (select id from bookings where notes = 'busy-test'); delete from bookings where notes = 'busy-test'`)
const hoursWas = sql(`select coalesce(hours::text, '') from venue_settings where venue_slug = '${CLUB}'`), costsWas = sql(`select row_to_json(x) from (select * from venue_settings where venue_slug = '${CLUB}') x`)
const b = await chromium.launch(), PHONE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }, PC = { viewport: { width: 1280, height: 900 } }
const dollars = s => Number((s.match(/-?\$([\d,.]+)/) ?? [])[1]?.replace(/,/g, '') ?? NaN)
try {
  clean(); sql(`update venue_settings set hours = null where venue_slug = '${CLUB}'`)
  // 90-minute games from 6:00 am on one court every day for four weeks, long enough ago not to clash with other tests' games.
  sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    select '${PEOPLE.ben.id}', c.id, ${T} - d, '13:00', '14:30', 90, 'completed', 45, 'card', 'busy-test' from generate_series(1, 28) d, (select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1) c
    where not exists (select 1 from bookings x where x.court_id = c.id and x.date = ${T} - d and x.status in ('confirmed','completed','pending','blocked') and x.start_time < '14:30' and x.end_time > '13:00')`)
  const o = await open(b, 'owner', PHONE), p = o.page
  await visit(p, `/admin?tab=analytics&venue=${CLUB}`); await p.waitForSelector('[data-testid=best-slot-row], [data-testid=best-slots] p')
  ok('Phone: nothing wider than the screen', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  const tall = await p.evaluate(() => document.documentElement.scrollHeight); ok('…and about two screens long, not six', tall < 1500, String(tall))
  const cells = await p.locator('[data-testid=heat-cell]').evaluateAll(els => els.map(e => ({ day: +e.dataset.day, h: +e.dataset.hour, pct: +e.dataset.pct })))
  const real = (dow, h) => Number(sql(`with d as (select ${T} - g as d from generate_series(0, 29) g), c as (select id from courts where venue_slug = '${CLUB}' and is_active)
    select round(100.0 * coalesce((select sum(greatest(0, extract(epoch from least(end_time, '${String(h + 1).padStart(2, '0')}:00'::time) - greatest(start_time, '${String(h).padStart(2, '0')}:00'::time)) / 60)) from bookings where court_id in (select id from c) and status in ('confirmed','completed') and date in (select d from d) and extract(isodow from date) = ${dow + 1}), 0)
      / (60 * (select count(*) from c) * (select count(*) from d where extract(isodow from d) = ${dow + 1})))`))
  const off = [[0, 13], [0, 14], [3, 14], [5, 13], [6, 18]].map(([d, h]) => [cells.find(c => c.day === d && c.h === h)?.pct, real(d, h)]).filter(([a, r]) => Math.abs(a - r) > 1)
  ok('The picture has every open hour of the week', cells.length === 7 * 15, String(cells.length))
  ok('…and each hour is what the database says, by the minutes played', off.length === 0, JSON.stringify(off))
  ok('A 1:00 to 2:30 game shows at 2 pm too', cells.filter(c => c.h === 14).every(c => c.pct > 0), cells.filter(c => c.h === 14).map(c => c.pct).join(' '))
  await p.locator('[data-testid=heat-cell][data-day="0"][data-hour="14"]').click()
  ok('Tapping an hour reads it out', /Mondays 2 pm: \d+% full/.test(await p.innerText('[data-testid=heat-line]')), await p.innerText('[data-testid=heat-line]'))
  const blues = await p.evaluate(() => { const c = [...document.querySelectorAll('[data-testid=heat-cell]')].filter(x => x.dataset.pct !== 'closed').map(x => [+x.dataset.pct, getComputedStyle(x).backgroundColor]).sort((a, b) => b[0] - a[0]); return { top: c[0], rest: [...new Set(c.filter(x => x[0] > 0).map(x => x[1]))], none: [...new Set(c.filter(x => x[0] === 0).map(x => x[1]))] } })
  ok('The busiest hour is the deepest blue, the same blue as on Numbers, and hours with no games are one plain grey', blues.top[0] > 0 && blues.top[1] === 'rgb(29, 95, 224)' && blues.none.length <= 1 && !blues.none.some(x => blues.rest.includes(x)), JSON.stringify(blues))
  const blueOf = async scheme => { await p.emulateMedia({ colorScheme: scheme }); await p.waitForTimeout(400); return (await p.locator('[data-testid=heat-cell]').evaluateAll(e => e.filter(x => +x.dataset.pct > 0).map(x => getComputedStyle(x).backgroundColor))).join() }
  const inLight = await blueOf('light'), inDark = await blueOf('dark'); await p.emulateMedia({ colorScheme: 'light' })
  ok('…and every blue is the same in light and dark mode', inLight.length > 0 && inLight === inDark)
  ok('The times to fill are ringed on the picture', await p.locator('[data-testid=heat-cell][data-fill=yes]').count() > 0)
  await visit(p, `/admin/numbers?venue=${CLUB}&p=month`)

  // The rows open, and a link straight to who owes.
  await visit(p, `/admin?tab=analytics&venue=${CLUB}`)
  for (const [row, sheet] of [['row-members', 'members-sheet'], ['row-weeks', 'weeks-sheet'], ['row-waiting', 'waiting-sheet'], ['row-owes', 'owes-sheet']]) {
    if (!await p.locator(`[data-testid=${row}]`).count()) continue
    await p.click(`[data-testid=${row}]`); ok(`${row} opens`, await p.locator(`[data-testid=${sheet}]`).isVisible().catch(() => false)); await p.keyboard.press('Escape')
  }
  await visit(p, `/admin?tab=analytics&venue=${CLUB}#unpaid-shares`); await p.waitForSelector('[data-testid=owes-sheet]', { timeout: 8000 }).catch(() => {})
  ok('A link to who owes opens that list', await p.locator('[data-testid=owes-sheet]').count() === 1); await p.keyboard.press('Escape')

  // One set of dates for both pages.
  await p.click('[data-testid=change-dates]'); await p.click('[data-testid=report-period-lastMonth]')
  const dates = await p.innerText('[data-testid=report-range]'); await p.click('[data-testid=go-takings]'); await p.waitForSelector('[data-testid=takings-tab]')
  ok('Changing the dates on one keeps them on the other', dates === await p.innerText('[data-testid=report-range]') && /^1 to (28|29|30|31) /.test(dates), dates)
  ok('…and the address follows', /tab=reports/.test(p.url()), p.url())
  const took = where => Number(sql(`select coalesce(sum(price_nzd), 0) from bookings b join courts c on c.id = b.court_id where c.venue_slug = '${CLUB}' and b.status in ('confirmed','completed') and ${where}`))
  const lm = took(`date_trunc('month', date) = date_trunc('month', ${T} - interval '1 month')`)
  ok('Last month: the total is what the database says', Math.abs(dollars(await p.innerText('[data-testid=taken-total]')) - lm) <= 0.5, `${await p.innerText('[data-testid=taken-total]')} vs ${lm}`)
  await p.click('[data-testid=change-dates]'); await p.click('[data-testid=report-period-30]')
  const m30 = took(`date between ${T} - 29 and ${T}`), total = dollars(await p.innerText('[data-testid=taken-total]'))
  ok('Last 30 days: the total is right', Math.abs(total - m30) <= 0.5, `${total} vs ${m30}`)
  const sum = async id => (await p.locator(`[data-testid=${id}] b`).allInnerTexts()).map(dollars).filter(Number.isFinite).reduce((a, x) => a + x, 0)
  const byCourt = await sum('report-by-court'), byPaid = await sum('report-by-method')
  ok('By court, and how people paid, add up to it', Math.abs(byCourt - m30) <= 5 && Math.abs(byPaid - m30) <= 5, `${byCourt} ${byPaid} ${m30}`)
  ok('Phone: Takings fits too', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await p.click('[data-testid=row-gift]'); ok('Wallet and gift cards opens, session credits with it', await p.locator('[data-testid=gift-sheet] [data-testid=report-credits]').count() === 1); await p.keyboard.press('Escape')

  // Downloads, on the phone.
  await p.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed = document.querySelector('[data-testid=download-sheet]') ? -1 : 1 } })
  const get = async kind => { await p.click('[data-testid=takings-download]'); await p.click(`[data-testid=file-${kind}]`); const d = p.waitForEvent('download', { timeout: 20000 }); await p.click('[data-testid=sheet-action]'); const f = await d; const path = `/tmp/busy-${kind}`; await f.saveAs(path); return { name: f.suggestedFilename(), size: fs.statSync(path).size, path } }
  const x = await get('xlsx'); ok('Excel downloads on a phone', /\.xlsx$/.test(x.name) && x.size > 5000 && fs.readFileSync(x.path).subarray(0, 2).toString() === 'PK', JSON.stringify(x))
  const c = await get('csv'), lines = fs.readFileSync(c.path, 'utf8').trim().split('\n').length, n30 = Number(sql(`select count(*) from bookings b join courts c on c.id = b.court_id where c.venue_slug = '${CLUB}' and b.status in ('confirmed','completed') and date between ${T} - 29 and ${T}`))
  ok('The plain list downloads on a phone, with every booking', /\.csv$/.test(c.name) && lines > n30, `${lines} lines, ${n30} bookings`)
  await p.click('[data-testid=takings-download]'); await p.click('[data-testid=file-pdf]'); await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(500)
  ok('PDF opens the print page, with the pop-up out of the way', await p.evaluate(() => window.__printed) === 1)
  await p.emulateMedia({ media: 'print' }); ok('…printing only the report', await p.locator('[data-testid=report-sheet]').isVisible() && !await p.locator('[data-testid=takings-tab]').isVisible()); await p.emulateMedia({ media: 'screen' })

  // Running costs set in Club settings: the line, and what was left.
  await p.evaluate(async v => { await fetch('/api/admin/running-costs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: v, monthly: 900, show: true }) }) }, CLUB)
  const w = await open(b, 'owner', PC), wp = w.page
  await visit(wp, `/admin?tab=reports&venue=${CLUB}`)
  const cutOff = pg => pg.evaluate(() => [...document.querySelectorAll('main .overflow-hidden')].filter(e => e.offsetHeight > 40 && e.scrollHeight > e.clientHeight + 1).map(e => `${e.dataset.testid}: ${e.scrollHeight} in ${e.clientHeight}`))
  const cutT = await cutOff(wp); ok('Computer: no list on Takings is cut off', cutT.length === 0, cutT.join(' | '))
  await wp.click('[data-testid=go-busy]'); await wp.waitForSelector('[data-testid=best-slot-row]'); const cutB = await cutOff(wp); ok('…or on Busy times', cutB.length === 0, cutB.join(' | '))
  await wp.click('[data-testid=go-takings]'); await wp.waitForSelector('[data-testid=report-breakeven-line]')
  ok('Computer: running costs draw the line on the chart', await wp.locator('[data-testid=report-breakeven-line]').count() === 1)
  await wp.click('[data-testid=row-left]')
  const [taken, cost, left] = [await wp.innerText('[data-testid=report-be-taken]'), await wp.innerText('[data-testid=report-be-costs]'), await wp.innerText('[data-testid=report-be-left]')]
  ok('…and Left after costs is taken less costs', Math.abs(dollars(taken) - dollars(cost) - (/−/.test(left) ? -1 : 1) * dollars(left)) <= 2, [taken, cost, left].join(' | ').replace(/\n/g, ' '))
  await wp.click('[data-testid=left-sheet] [role=switch]'); await wp.waitForTimeout(1200)
  ok('The line can be switched off', await wp.locator('[data-testid=report-breakeven-line]').count() === 0)
  await wp.keyboard.press('Escape'); await wp.click('[data-testid=change-dates-wide]'); ok('Computer: the dates button opens the same choices', await wp.locator('[data-testid=dates-sheet] [data-testid^=report-period-]').count() === 6)
  ok('No page errors', o.errors.length === 0 && w.errors.length === 0, [...o.errors, ...w.errors].join(' | '))
} finally {
  clean(); const was = JSON.parse(costsWas || '{}'), cols = Object.keys(was).filter(k => /running|cost|breakeven/i.test(k) && !/setup/.test(k)), lit = v => v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`
  sql(`update venue_settings set hours = ${hoursWas ? lit(hoursWas) : 'null'}${cols.map(k => `, ${k} = ${lit(was[k])}`).join('')} where venue_slug = '${CLUB}'`)
}
await done(b)
