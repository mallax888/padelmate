// A button lands on the very thing it names, not on a general page: a game on Home, a booking, a waiting-list time, the
// plans, the message to players, a receipt. And no button is left hanging off to one side when another isn't shown.
import { chromium, open, visit, ok, done, BASE, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim().split('\n').filter(x => x !== 'SET').join('\n')
const R = 'set session_replication_role = replica;', C = 'auckland-takapuna', A = PEOPLE.alice.id, B = PEOPLE.ben.id, NZ = `(now() at time zone 'Pacific/Auckland')::date`
const court = n => `(select id from courts where venue_slug = '${C}' order by name offset ${n} limit 1)`
const book = (who, n, day, at) => { sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method, notes) values ('${who}', ${court(n)}, ${NZ} + ${day}, '${at}', '${at}'::time + interval '1 hour', 60, 40, 'confirmed', 'card', 'right-place ${day}')`); return sql(`select id from bookings where notes = 'right-place ${day}'`) }
const clear = () => sql(`${R} delete from open_matches where notes = 'right-place'; delete from waitlist where start_time = '18:15'; delete from notifications where type like 'waitlist_open%'; delete from bookings where notes like 'right-place%'`)
const b = await chromium.launch()
try {
  clear()
  const first = book(A, 0, 3, '10:00'), second = book(A, 0, 5, '11:00'), theirs = book(B, 1, 6, '12:00')
  sql(`${R} update bookings set stripe_payment_id = 'pi_receipt_test' where id = '${first}'; insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, visibility, match_type, skill_min, skill_max, spots_total, notes) select id, user_id, '${C}', court_id, date, start_time, end_time, 'public', 'casual', 0, 7, 4, 'right-place' from bookings where id = '${theirs}'`)
  const game = sql(`select id from open_matches where notes = 'right-place'`)
  const ph = await open(b, 'alice', { viewport: { width: 375, height: 667 } }), pc = await open(b, 'alice', { viewport: { width: 1280, height: 860 } })

  await visit(ph.page, '/home')
  const join = ph.page.locator(`a[href="/find-a-game?game=${game}"]:visible`).first()
  ok('Home: Join on a game links to that game', await join.count() === 1)
  await join.click(); const card = ph.page.locator(`#game-${game}`); await card.waitFor()
  ok('…and lands on it, lit up', await ph.page.waitForFunction(id => document.getElementById(id)?.classList.contains('lit-game'), `game-${game}`, { timeout: 5000 }).then(() => true, () => false))
  await visit(ph.page, '/find-a-game?game=00000000-0000-4000-8000-000000000000')
  ok('…a game that has gone says so', await ph.page.getByText('That game has just filled up').first().waitFor({ timeout: 5000 }).then(() => true, () => false))

  await visit(pc.page, '/home')
  await pc.page.locator(`[data-testid=coming-up] a[href="/mybookings?open=${second}"]`).click()
  ok('Home, Coming up: a game opens that booking', await pc.page.locator(`#booking-${second} [data-testid=booking-open]`).waitFor({ timeout: 8000 }).then(() => true, () => false))

  // Two waiting-list times have opened: Book on the older one opens the older one.
  sql(`${R} insert into waitlist (user_id, venue_slug, date, start_time, duration_minutes, status, notified_at) values ('${A}', '${C}', ${NZ} + 8, '18:15', 60, 'notified', now() - interval '2 hours'), ('${A}', '${C}', ${NZ} + 9, '18:15', 60, 'notified', now())`)
  const day = sql(`select to_char(${NZ} + 8, 'YYYY-MM-DD')`)
  await visit(ph.page, '/mybookings')
  ok('Waiting list: Book opens the day you tapped', await ph.page.locator(`[data-testid=waiting-card] a[href*="ud=${day}"]`).count() === 1)

  // The four actions stay two by two when it's too late to change, and Change says why.
  sql(`${R} update bookings set date = ((now() at time zone 'Pacific/Auckland') + interval '5 hours')::date, start_time = date_trunc('hour', (now() at time zone 'Pacific/Auckland') + interval '5 hours')::time, end_time = (date_trunc('hour', (now() at time zone 'Pacific/Auckland') + interval '5 hours') + interval '59 minutes')::time where id = '${first}'`)
  await visit(ph.page, `/mybookings?open=${first}`)
  const acts = ph.page.locator('[data-testid=booking-actions] > *'); await acts.first().waitFor()
  const boxes = await acts.evaluateAll(l => l.map(e => { const q = e.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top), Math.round(q.width)] }))
  ok('Too late to change: still four buttons, two by two', boxes.length === 4 && boxes[2][1] === boxes[3][1] && boxes[0][0] === boxes[2][0] && boxes[1][0] === boxes[3][0], JSON.stringify(boxes))
  await ph.page.locator('[data-testid=booking-reschedule]').click({ force: true })
  ok('…and the greyed Change says why', await ph.page.getByText(/too late to move this game/).first().waitFor({ timeout: 5000 }).then(() => true, () => false))

  // Receipt: the player's own page at Stripe, never the business log in; someone else's booking never.
  ok('Receipt no longer goes to the Stripe business log in', !(await ph.page.content()).includes('dashboard.stripe.com') && await ph.page.locator(`a[href="/api/receipt?booking=${first}"]`).count() === 1)
  const to = async (page, id) => { const r = await page.request.get(`${BASE}/api/receipt?booking=${id}`, { maxRedirects: 0 }); return r.headers().location ?? '' }
  ok('…it opens their own receipt', await to(ph.page, first) === 'https://pay.stripe.com/receipts/test', await to(ph.page, first))
  const other = await open(b, 'ben')
  ok('…and nobody else can open it', /receipt=none/.test(await to(other.page, first)))
  await other.ctx.close()

  for (const [name, view] of [['phone', { width: 375, height: 760 }], ['computer', { width: 1280, height: 860 }]]) {
    const o = await open(b, 'owner', { viewport: view })
    await visit(o.page, '/admin/starter#launch-message'); await o.page.locator('[data-testid=send-to-players]').click(); await o.page.waitForURL(/\/players/)
    const box = o.page.locator('[data-testid=announce-body]:visible')
    ok(`Starter pack (${name}): Send to my player list brings the message with it`, await box.waitFor({ timeout: 8000 }).then(async () => (await box.inputValue()).length > 40, () => false))
    await o.ctx.close()
  }

  // In Player view, an alert about the club opens the club's page, not Home.
  sql(`${R} insert into notifications (user_id, type, message) values ('${PEOPLE.owner.id}', 'monthly_report', 'right-place report')`)
  const o = await open(b, 'owner', { viewport: { width: 375, height: 700 } }); await o.ctx.addCookies([{ name: 'pc_view', value: 'player', url: BASE }])
  await visit(o.page, '/home'); await o.page.locator('button[aria-label*=otification]:visible').first().click(); await o.page.locator('[data-testid=notif-row]', { hasText: 'right-place report' }).click()
  ok('Player view: tapping the monthly report alert opens the report', await o.page.waitForURL(/\/admin\/report/, { timeout: 8000 }).then(async () => { await o.page.waitForTimeout(1200); return /\/admin\/report/.test(o.page.url()) }, () => false), o.page.url())
} finally { clear(); sql(`${R} delete from notifications where message = 'right-place report'`) }
await done(b)
