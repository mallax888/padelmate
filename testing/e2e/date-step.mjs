// Book a court, "When?": one real month at a time, and beside it (on a computer) the ticket and the day's chart.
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
  const look = () => p.evaluate(() => { const box = x => x.getBoundingClientRect(), all = [...document.querySelectorAll('[data-testid=date-tile], [data-testid=date-off]')], m = document.querySelector('[data-testid=month-name]'); return { month: m.dataset.month, name: m.textContent, bottom: Math.max(...all.map(x => box(x).bottom)), days: all.map(x => ({ d: x.dataset.date, can: x.dataset.testid === 'date-tile', left: Math.round(box(x).left) })) } })
  // One real month at a time: this one first, every day of it, made up to full weeks; then on to the next.
  const now = await look(), M = day(0).slice(0, 7), next = day(29).slice(0, 7), len = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate(), weekday = d => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7
  ok('Opens on this month, by name', now.month === M && now.name === new Date(M + '-15T12:00:00Z').toLocaleString('en-NZ', { month: 'long' }), `${now.name} ${now.month}`)
  ok('…every day of it, in full weeks, each weekday under its own', now.days.filter(x => x.d.startsWith(M)).length === len(M) && now.days.length % 7 === 0 && now.days.every((x, k) => weekday(x.d) === k % 7) && new Set(now.days.map(x => x.left)).size === 7 && now.bottom < 900, `ends at ${Math.round(now.bottom)}`)
  const seen = new Set(now.days.filter(x => x.can).map(x => x.d))
  ok('…days that have gone can’t be picked', now.days.every(x => x.d >= day(0) || !x.can))
  if (next !== M) {
    ok('The lime button is named for the next month', (await p.innerText(Q('month-next'))).trim().startsWith(new Date(next + '-15T12:00:00Z').toLocaleString('en-NZ', { month: 'long' })) || next.slice(5) - M.slice(5) > 1)
    while ((await look()).month < next) { await p.click(Q('month-next')); (await look()).days.filter(x => x.can).forEach(x => seen.add(x.d)) }
    const then = await look(); ok('…and goes there, with a way back', then.month === next && then.days.filter(x => x.d.startsWith(next)).length === len(next)); await pic(p, 'date-next')
    ok('…where days past the last one say how far ahead you can book', await (async () => { const far = then.days.find(x => x.d > day(29)); if (!far) return true; await p.locator(`[data-date="${far.d}"]`).click({ force: true }); await p.waitForTimeout(300); return /You can book up to/.test((await p.locator('[role=status]').allInnerTexts()).join()) })())
  }
  ok('All 30 days can be reached', Array.from({ length: 30 }, (_, k) => day(k)).every(d => seen.has(d)), `${seen.size} seen`)
  const tile = async n => showDate(p, day(n))
  ok('…a day says how full it is, to a screen reader too', /nearly full/.test(await (await tile(8)).getAttribute('aria-label')) && /quiet/.test(await (await tile(20)).getAttribute('aria-label')))
  ok('The club’s name is there once, not twice', (await p.locator('[data-testid=open-question]').innerText()).split('Pacific Padel Takapuna').length === 2)
  ok('The ticket waits for a day, with a price to go on', /Pick a day/.test(await p.innerText(Q('panel-day'))) && /\$\d/.test(await p.innerText(Q('booking-summary-price'))) && /each with four/.test(await p.innerText(Q('panel-each')))); await pic(p, 'date-start')
  await (await tile(9)).hover(); await p.waitForTimeout(150); let c = await p.innerText(Q('day-chart')); ok('Mouse on a day: its evening is taken from 5 to 8, so 8 pm is offered', /Evening spots still free/.test(c) && /8:00 pm/.test(c) && !/5:00 pm|6:00 pm|7:00 pm/.test(c), c.replace(/\n/g, ' '))
  ok('…and the chart is full exactly there', (await p.locator(Q('day-bar')).evaluateAll(e => e.map(x => x.dataset.full))).filter(x => x === '1.00').length === 3); await pic(p, 'date-hover')
  await (await tile(9)).click(); await p.locator(Q('length-dial')).first().waitFor(); const w = await p.innerText(Q('panel-day')); ok('Picked: the ticket has the day, and says what’s next', !/Pick a day/.test(w) && /Length\s*Up next/.test(await p.innerText(Q('booking-summary')))); await pic(p, 'date-length')
  await p.locator(Q('length-dial')).nth(1).click(); await p.waitForTimeout(500); ok('…then the length', /Length\s*60 min\s*Time\s*Up next/i.test(await p.innerText(Q('booking-summary'))), (await p.innerText(Q('booking-summary'))).replace(/\n/g, ' '))
  for (const [n, vp] of [['iPhone SE', { width: 375, height: 667 }], ['smallest phone', { width: 320, height: 568 }]]) {
    const m = await open(b, 'alice', { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }); await visit(m.page, `/book?club=${C}`); await m.page.locator(Q('date-tile')).first().waitFor(); if (await m.page.locator(`${Q('show-early')}:visible`).count()) await m.page.click(Q('show-early')) // late in the month the weeks that have gone are folded away
    const z = await m.page.evaluate(() => { const t = [...document.querySelectorAll('[data-testid=date-tile], [data-testid=date-off]')].map(x => x.getBoundingClientRect()); return { wide: document.documentElement.scrollWidth > innerWidth + 1, w: Math.min(...t.map(x => x.width)), h: Math.min(...t.map(x => x.height)), tall: t.at(-1).bottom - t[0].top } })
    const rows = await m.page.evaluate(() => { const t = [...document.querySelectorAll('[data-testid=date-tile], [data-testid=date-off]')].map(x => x.getBoundingClientRect()), u = k => new Set(t.map(x => Math.round(x[k]))).size; return { n: t.length, sizes: u('height') + u('width'), cols: u('left'), rows: u('top') } })
    ok(`${n}: a full grid, seven across, every box the same size`, rows.n % 7 === 0 && rows.cols === 7 && rows.rows === rows.n / 7 && rows.sizes <= 3, JSON.stringify(rows)) // a width can round either way by a pixel
    // A month that touches six weeks is a row taller; only the very smallest phone scrolls a little for it.
    ok(`${n}: the whole month fits between the bars, nothing off the side`, !z.wide && z.h >= 44 && z.tall < vp.height - (rows.rows > 5 && vp.width < 375 ? 40 : 130), JSON.stringify(z))
    if (vp.width === 375 && await m.page.locator(Q('date-off')).count()) { await m.page.locator(Q('date-off')).last().click({ force: true }); await m.page.waitForTimeout(300); ok('…a grey day says why it can’t be picked', /You can book up to|been and gone/.test((await m.page.locator('[role=status]').allInnerTexts()).join())) }
    if (vp.width === 375) { ok('…and each day is wide enough to tap', z.w >= 42, String(z.w)); await m.page.locator(Q('date-grid')).evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130)); await pic(m.page, 'date-phone') }
    ok(`${n}: no page errors`, m.errors.length === 0, m.errors.join())
  }
  const L = await open(b, 'alice', { viewport: { width: 1440, height: 900 }, colorScheme: 'light', timezoneId: 'Pacific/Auckland' }); await visit(L.page, `/book?club=${C}`); await L.page.locator(Q('date-tile')).first().waitFor(); await pic(L.page, 'date-light')
  ok('No page errors', s.errors.length === 0, s.errors.join())
} finally { wipe() }
await done(b)
