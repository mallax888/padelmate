// The Board and Bookings for whoever runs the club: the courts first, one set of colours on a phone and a computer,
// bookings by time, and a booking that opens, moves and cancels from either page.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', R = 'set session_replication_role = replica;', T = `(now() at time zone 'Pacific/Auckland')::date`, N = 11, { alice, ben, cara, desk } = PEOPLE
const day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`), cs = sql(`select id from courts where venue_slug = '${C}' and is_active order by name`).split('\n'), now = Number(sql(`select extract(hour from now() at time zone 'Pacific/Auckland') * 60 + extract(minute from now() at time zone 'Pacific/Auckland')`))
const wipe = () => sql(`${R} delete from bookings where notes like 'bb-look%' or (court_id in ('${cs.join("','")}') and date = ${T} + ${N})`)
const add = (who, court, n, from, to, status = 'confirmed') => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${who.id}', '${cs[court]}', ${T} + ${n}, '${from}', '${to}', extract(epoch from time '${to}' - time '${from}') / 60, '${status}', ${status === 'blocked' ? 0 : 60}, '${status === 'blocked' ? 'staff_block' : 'card'}', 'bb-look${status === 'blocked' ? ' repairs' : ''}') returning id`)
wipe()
const unpaid = add(ben, 2, N, '13:00', '14:30', 'pending'), paid = add(alice, 0, N, '13:00', '14:30'), other = add(cara, 1, N, '13:00', '14:00'); add(cara, 3, N, '16:00', '17:00'); add(desk, 1, N, '16:00', '18:00', 'blocked')
const over = now >= 8 * 60 + 5 ? add(cara, 3, 0, '07:00', '07:30') : null
const Q = t => `[data-testid=${t}]`, b = await chromium.launch(), tz = { timezoneId: 'Pacific/Auckland', colorScheme: 'dark' }, SE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, ...tz }, PC = { viewport: { width: 1280, height: 860 }, ...tz }
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), go = async (p, date) => { for (let i = 0; i < N; i++) await p.click(Q('board-next')); await p.waitForTimeout(300); return p.locator(`${Q('strip-day')}[data-date="${date}"][aria-pressed=true]`).count() }
try {
  const [phone, wide, owner, book] = await Promise.all([['desk', SE], ['desk', PC], ['owner', PC], ['alice', SE]].map(([w, o]) => open(b, w, o))), p = phone.page, w = wide.page
  await Promise.all([visit(p, `/admin?tab=board&venue=${C}`), visit(w, `/admin?tab=board&venue=${C}`), visit(owner.page, `/admin?tab=board&venue=${C}`)])
  // ── The Board
  const top = await p.locator(Q('day-phone')).evaluate(e => e.getBoundingClientRect().top)
  ok('Phone: the Board opens on today, with the courts on screen straight away', top < 400 && await p.locator(`${Q('strip-day')}[aria-pressed=true]`).getAttribute('data-date') === day(0) && await fits(p), `courts start at ${Math.round(top)}`)
  ok('…seven days, Monday first, each saying how full it is', await p.locator(Q('strip-day')).evaluateAll(e => e.length === 7 && /^Monday/.test(e[0].ariaLabel) && e.every(x => /, (quiet|filling up|nearly full)$/.test(x.ariaLabel) && x.getBoundingClientRect().height >= 44)))
  ok('…and no boxes of numbers in front of them', !/Paying members|Players today|Quick actions/.test(await p.locator('main').innerText()))
  ok('The arrows and the days agree', await go(p, day(N)) === 1 && await go(w, day(N)) === 1 && await go(owner.page, day(N)) === 1)
  const free = pg => pg.evaluate(() => { const see = s => [...document.querySelectorAll(s)].filter(e => e.checkVisibility()).map(e => e.getBoundingClientRect()), pills = see('[data-testid=day-phone-pill]'), games = see('[data-testid=day-phone-game]'); return { pills: pills.length, under: pills.filter(q => games.some(g => q.left < g.right - 1 && q.right > g.left + 1 && q.top < g.bottom - 1 && q.bottom > g.top + 1)).length } })
  const [half, same] = [await free(p), await w.locator(`${Q('day-pill')}:visible`).count()]
  ok('Phone: a soft pill for every free half hour, the same ones as on a computer, none under a game', half.pills > 0 && half.pills === same && half.under === 0, `${half.pills} on the phone, ${same} on the computer, ${half.under} under a game`)
  const look = async (pg, sel, who) => pg.locator(`${sel}:visible`, { hasText: who }).first().evaluate(e => getComputedStyle(e).backgroundImage)
  const [a, z] = [await look(p, Q('day-phone-game'), 'Alice'), await look(w, Q('day-block'), 'Alice')]
  ok('A booked game is the same blue on a phone and a computer', a === z && /gradient/.test(a), `${a} | ${z}`)
  ok('…and one that isn’t paid has an orange dot on both', await w.locator(`${Q('day-block')}:visible`, { hasText: 'Ben' }).locator(Q('not-paid-dot')).count() === 1 && await w.locator(`${Q('day-block')} ${Q('not-paid-dot')}`).count() === 1 && /to pay/.test(await p.locator(Q('day-phone-game'), { hasText: 'Ben' }).getAttribute('aria-label')))
  ok('…with one key: Booked, Open play, Blocked, Not paid', /Booked\s+Open play\s+Blocked\s+Not paid/.test(await p.locator(Q('board-key')).innerText()) && await w.locator(Q('board-key')).count() === 1)
  ok('Computer: the day in one line, blocked time not counted as a game', /4 games/.test(await w.locator(Q('day-summary')).innerText()), await w.locator(Q('day-summary')).innerText())
  ok('…money for the investor only', !/\$/.test(await w.locator('main').innerText()) && /\$180\.00 paid, \$60\.00 to pay/.test(await owner.page.locator(Q('day-summary-money')).innerText()), await owner.page.locator(Q('day-summary-money')).innerText())
  await p.getByRole('button', { name: 'month', exact: true }).click(); await p.waitForTimeout(300); ok('Phone, month: how many games, nothing cut short', await p.locator(Q('month-count')).count() > 0 && await p.locator(Q('month-count')).evaluateAll(e => e.every(x => x.scrollWidth <= x.clientWidth + 1)) && await fits(p))
  // ── Bookings
  await Promise.all([visit(p, `/admin?tab=bookings&venue=${C}`), visit(w, `/admin?tab=bookings&venue=${C}`), visit(owner.page, `/admin?tab=bookings&venue=${C}`)]); await p.waitForTimeout(500)
  const mine = p.locator(`${Q('booking-day')}[data-date="${day(N)}"]`), one = mine.locator(Q('booking-time')).first()
  ok('Phone: one time, its courts under it in order', /^1:00 pm/.test(await one.innerText()) && (await one.locator(Q('booking-card')).evaluateAll(e => e.map(x => x.dataset.bookingId).join())) === [paid, other, unpaid].join() && await fits(p), (await one.innerText()).replace(/\n/g, ' '))
  ok('…it only speaks up about a game that isn’t paid', await one.locator(Q('booking-card-status')).allInnerTexts().then(t => t.join() === 'Not paid') && !/confirmed|pending/i.test(await mine.innerText()))
  ok('…and counts games, not blocked time', /4 games/.test(await mine.locator(Q('booking-day-count')).innerText()) && /repairs/.test(await mine.innerText()))
  const web = w.locator(`${Q('bookings-web')} section[data-date="${day(N)}"]`)
  const lines = (await web.locator(Q('booking-row')).allInnerTexts()).map(t => t.replace(/\s+/g, ' '))
  ok('Computer: one line a game, in time and court order: when, which court, who, and whether it’s paid', lines.length === 5 && /^1:00.2:30 pm Court 1 .*Alice.* 90 min Paid/.test(lines[0]) && /Court 2 .*Cara.* 60 min Paid/.test(lines[1]) && /Court 3 .*Ben.* Not paid/.test(lines[2]) && /repairs.* Blocked/.test(lines[3]), lines.join(' | '))
  ok('…with no empty boxes for free courts, and the day opens the Board', !/Free/.test(await web.innerText()) && await web.locator(Q('booking-day-board')).count() === 1)
  sql(`${R} insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${paid}', '${alice.id}', null, 15, 'pending'), ('${paid}', '${alice.id}', '${ben.id}', 15, 'pending')`); await visit(w, `/admin?tab=bookings&venue=${C}`)
  ok('…a booked game with shares still owing says how many, never Paid', /2 to pay/.test(await web.locator(`[data-row-id="${paid}"]`).innerText()), await web.locator(`[data-row-id="${paid}"]`).innerText())
  sql(`${R} delete from booking_splits where booking_id = '${paid}'`)
  ok('…the investor sees the prices, a manager doesn’t', /\$60/.test(await owner.page.locator(`${Q('bookings-web')} section[data-date="${day(N)}"]`).innerText()) && !/\$/.test(await w.locator('main').innerText()))
  if (over) {
    const has = () => p.locator(`[data-booking-id="${over}"]`).count(), before = await has(); await p.click(Q('bookings-view-past')); await p.waitForTimeout(300)
    ok('A game that finished earlier today is in Past, not Upcoming', before === 0 && await has() === 1); await p.click(Q('bookings-view-upcoming'))
  }
  await p.fill(Q('bookings-find'), 'BEN'); await p.waitForTimeout(300); ok('Find who booked: only theirs', await mine.locator(Q('booking-card')).count() === 1 && (await p.locator(`${Q('booking-face')} .truncate`).allInnerTexts()).every(t => /ben/i.test(t)))
  await p.fill(Q('bookings-find'), 'zzz'); await p.waitForTimeout(200); ok('…and says so when there are none', /No upcoming bookings made by “zzz”/.test(await p.locator(Q('bookings-empty')).innerText())); await p.fill(Q('bookings-find'), '')
  // ── Open it, move it, cancel it
  const at = id => sql(`select court_id || ' ' || left(start_time::text, 5) || ' ' || status from bookings where id = '${id}'`), sheet = pg => pg.locator(`${Q('booking-details')} ${Q('sheet-action')}:visible`)
  await mine.locator(`[data-booking-id="${paid}"] ${Q('booking-face')}`).tap(); await sheet(p).waitFor(); await p.waitForTimeout(500); ok('Phone: one tap opens a booking and does nothing else', await p.locator(Q('ask')).count() === 0); await sheet(p).click(); await p.locator(Q('move-game')).waitFor(); await p.locator(`${Q('move-game')} ${Q('sheet-action')}`).click(); await p.locator(Q('undo-move')).waitFor()
  ok('Phone: tap a booking, Move this game, and it moves', at(paid) !== `${cs[0]} 13:00 confirmed`, at(paid)); await p.locator(Q('undo-move')).click(); await p.getByText('Put back.').waitFor()
  ok('…with Undo', at(paid) === `${cs[0]} 13:00 confirmed`, at(paid))
  await web.locator(`[data-row-id="${other}"]`).click(); await w.locator(`${Q('roster-cancel')}:visible`).click(); await w.locator(Q('ask')).waitFor()
  ok('Computer: Cancel this booking asks first', at(other).endsWith('confirmed') && await w.locator(Q('ask')).evaluate(e => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + 20); return e.contains(t) || t.contains(e) }))
  await w.locator(`${Q('ask')} ${Q('sheet-action')}, ${Q('ask')} + * ${Q('sheet-action')}`).first().click().catch(() => w.locator(Q('sheet-action')).last().click()); for (let i = 0; i < 20 && !at(other).endsWith('cancelled'); i++) await w.waitForTimeout(250)
  await w.waitForTimeout(600); ok('…then cancels it and closes', at(other).endsWith('cancelled') && await w.locator(`${Q('booking-details')}:visible`).count() === 0, at(other))
  // ── Book a court: all four weeks
  await visit(book.page, `/book?club=${C}`); await book.page.locator(Q('date-tile')).first().waitFor()
  const y = await book.page.locator(`[data-date="${day(27)}"]`).evaluate(e => e.getBoundingClientRect().top)
  ok('Book a court on a phone: the fourth week is on the first screen, whatever the date', y <= 667 - 62, `last day starts at ${Math.round(y)}`)
  ok('No page errors', [phone, wide, owner, book].every(s => s.errors.length === 0), [phone, wide, owner, book].flatMap(s => s.errors).join(' | '))
} finally { wipe() }
await done(b)
