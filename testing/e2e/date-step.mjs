// Book a court, "When?": always the next four weeks from today, and beside it (on a computer) the ticket and the day's chart.
import { chromium, open, visit, ok, done, showDate, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', NOTE = 'date-step', R = 'set session_replication_role = replica;', T = `(now() at time zone 'Pacific/Auckland')::date`
const wipe = () => sql(`${R} delete from bookings where notes = '${NOTE}'`), day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`)
const fill = (n, from, mins) => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) select '${PEOPLE.cara.id}', id, ${T} + ${n}, '${from}', time '${from}' + interval '${mins} minutes', ${mins}, 'confirmed', 0, 'staff_block', '${NOTE}' from courts where venue_slug = '${C}' and is_active`)
const b = await chromium.launch(), Q = t => `[data-testid=${t}]`, pic = async (p, n) => { if (process.env.PICS) { await p.waitForTimeout(600); console.log(`PIC|${n}|` + (await p.screenshot()).toString('base64')) } }
wipe()
try {
  fill(8, '07:00', 840); fill(9, '17:00', 180); fill(10, '10:00', 420); fill(3, '16:00', 300); fill(12, '18:00', 120); fill(15, '08:00', 600)
  const s = await open(b, 'alice', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }), p = s.page
  await visit(p, `/book?club=${C}`); await p.locator(Q('date-tile')).first().waitFor()
  const days = await p.locator(Q('date-tile')).evaluateAll(e => e.map(x => { const r = x.getBoundingClientRect(); return { d: x.dataset.date, left: Math.round(r.left), top: Math.round(r.top), bottom: r.bottom, off: x.disabled || x.getAttribute('aria-disabled') === 'true', faint: getComputedStyle(x).opacity !== '1', text: x.innerText.replace(/\s+/g, ' ') } }))
  ok('Always four weeks: 28 days in a row, today first', days.length === 28 && days.every((x, k) => x.d === day(k)) && /^Today /.test(days[0].text), `${days.length} from ${days[0].d}`)
  ok('…every one can be picked, and none is greyed out', days.every(x => !x.off && !x.faint) && await p.locator(Q('date-off')).count() === 0)
  ok('…seven across and four down, all on the screen', new Set(days.map(x => x.left)).size === 7 && new Set(days.map(x => x.top)).size === 4 && Math.max(...days.map(x => x.bottom)) < 900)
  const end = new Date(day(27) + 'T12:00:00Z').toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  ok('…and it says which day it runs to', (await p.innerText(Q('date-range'))).endsWith(end) && /Next 4 weeks/.test(await p.innerText(Q('weeks-name'))), await p.innerText(Q('date-range')))
  const tile = async n => showDate(p, day(n))
  ok('…a day says how full it is, to a screen reader too', /nearly full/.test(await (await tile(8)).getAttribute('aria-label')) && /quiet/.test(await (await tile(20)).getAttribute('aria-label')))
  const lit = async n => (await tile(n)).locator(Q('busy-line')).getAttribute('data-level'), empty = Number(sql(`select count(*) from bookings b join courts c on c.id = b.court_id where c.venue_slug = '${C}' and b.date = ${T} + 25 and b.status in ('confirmed','blocked')`)) === 0
  ok('…with three pieces to its line: 3 lit is nearly full, 2 filling up, and none lit with nothing booked', await lit(8) === '3' && await lit(10) === '2' && (!empty || await lit(25) === '0'), `${await lit(8)} ${await lit(10)} ${await lit(25)}`)
  ok('…and the words under the days match them', await p.locator(Q('date-grid')).evaluate(e => [...e.nextElementSibling.querySelectorAll('[data-testid=busy-line]')].map(x => `${x.parentElement.innerText.trim()} ${x.dataset.level}`).join()) === 'Quiet 1,Filling up 2,Nearly full 3')
  ok('The club’s name is there once, not twice', (await p.locator('[data-testid=open-question]').innerText()).split('Pacific Padel Takapuna').length === 2)
  ok('The ticket waits for a day, with a price to go on', /Pick a day/.test(await p.innerText(Q('panel-day'))) && /\$\d/.test(await p.innerText(Q('booking-summary-price'))) && /each with four/.test(await p.innerText(Q('panel-each')))); await pic(p, 'date-start')
  await (await tile(9)).hover(); await p.waitForTimeout(150); let c = await p.innerText(Q('day-chart')); ok('Mouse on a day: its evening is taken from 5 to 8, so 8 pm is offered', /Evening spots still free/.test(c) && /8:00 pm/.test(c) && !/5:00 pm|6:00 pm|7:00 pm/.test(c), c.replace(/\n/g, ' '))
  ok('…and the chart is full exactly there', (await p.locator(Q('day-bar')).evaluateAll(e => e.map(x => x.dataset.full))).filter(x => x === '1.00').length === 3); await pic(p, 'date-hover')
  await (await tile(9)).click(); await p.locator(Q('length-dial')).first().waitFor(); const w = await p.innerText(Q('panel-day')); ok('Picked: the ticket has the day, and says what’s next', !/Pick a day/.test(w) && /Length\s*Up next/.test(await p.innerText(Q('booking-summary')))); await pic(p, 'date-length')
  await p.locator(Q('length-dial')).nth(1).click(); await p.waitForTimeout(500); ok('…then the length', /Length\s*60 min\s*Time\s*Up next/i.test(await p.innerText(Q('booking-summary'))), (await p.innerText(Q('booking-summary'))).replace(/\n/g, ' '))
  for (const [n, vp] of [['iPhone SE', { width: 375, height: 667 }], ['smallest phone', { width: 320, height: 568 }]]) {
    const m = await open(b, 'alice', { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }); await visit(m.page, `/book?club=${C}`); await m.page.locator(Q('date-tile')).first().waitFor()
    const z = await m.page.evaluate(() => { const t = [...document.querySelectorAll('[data-testid=date-tile]')].map(x => x.getBoundingClientRect()); return { wide: document.documentElement.scrollWidth > innerWidth + 1, w: Math.min(...t.map(x => x.width)), h: Math.min(...t.map(x => x.height)), tall: t.at(-1).bottom - t[0].top } })
    const rows = await m.page.evaluate(() => { const t = [...document.querySelectorAll('[data-testid=date-tile]')].map(x => x.getBoundingClientRect()), u = k => new Set(t.map(x => Math.round(x[k]))).size; return { n: t.length, sizes: u('height') + u('width'), cols: u('left'), rows: u('top') } })
    ok(`${n}: a full grid, seven across, every box the same size`, rows.n === 28 && rows.cols === 7 && rows.rows === 4 && rows.sizes <= 3, JSON.stringify(rows)) // a width can round either way by a pixel
    ok(`${n}: all four weeks fit between the bars, nothing off the side`, !z.wide && z.h >= 44 && z.tall < vp.height - 220, JSON.stringify(z))
    if (vp.width === 375) { ok('…and each day is wide enough to tap', z.w >= 42, String(z.w)); await m.page.locator(Q('date-grid')).evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130)); await pic(m.page, 'date-phone') }
    ok(`${n}: no page errors`, m.errors.length === 0, m.errors.join())
  }
  const L = await open(b, 'alice', { viewport: { width: 1440, height: 900 }, colorScheme: 'light', timezoneId: 'Pacific/Auckland' }); await visit(L.page, `/book?club=${C}`); await L.page.locator(Q('date-tile')).first().waitFor(); await pic(L.page, 'date-light')
  ok('No page errors', s.errors.length === 0, s.errors.join())
} finally { wipe() }
await done(b)
