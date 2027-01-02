// The look-through fixes: the one ball, the one price style, My bookings (open booking on one ticket, round arrows,
// a real Close button, "You're booked!" with Tell your group and Add to calendar), Membership's PAY button without
// "/month", gift cards you can hand over yourself, and Open play's single "Start an open game" plus "Tell me when a
// game opens" (and the alert itself).
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'

const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const V = 'auckland-takapuna'
const clean = () => {
  sql(`delete from open_matches where notes = 'look-test'`)
  sql(`delete from bookings where notes = 'look-test'`)
  sql(`delete from notifications where type like 'open_play_alert%'`)
  sql(`update profiles set open_play_alerts = false where id in ('${PEOPLE.alice.id}', '${PEOPLE.ben.id}')`)
  sql(`delete from gift_cards where to_email = 'jonesy@look.test'`)
}
let hidden = []
clean()
const browser = await chromium.launch()
try {
  // The ball: one drawing everywhere (two seams across the top and bottom).
  const a = await open(browser, null)
  await visit(a.page, '/')
  ok('front page shows the PadelTech logo', await a.page.locator('nav [data-testid=logo] img').count() >= 1)
  await a.ctx.close()

  const p = await open(browser, 'alice', { permissions: ['clipboard-read', 'clipboard-write'] })
  // Membership: PAY $49 →, with /month only on the price above.
  await visit(p.page, '/membership')
  const pay = await p.page.locator('[data-testid=plan-pay]').first().innerText().catch(() => '')
  ok('membership PAY button has no "/month"', /PAY/i.test(pay) && !/month/i.test(pay), pay)
  ok('…and shows cents, like every price ($49.00)', /\$\d+\.\d\d/.test(pay), pay)
  const planPrices = await p.page.locator('[data-testid=plan-price]').allInnerTexts().catch(() => [])
  ok('plan prices show cents too', planPrices.length > 0 && planPrices.every(t => /Free|\$\d+\.\d\d/.test(t)), planPrices.join(' | '))
  const fam = await p.page.locator('[data-testid=plan-pay] .price-figure').first().evaluate(e => getComputedStyle(e).fontWeight).catch(() => '')
  ok('the pay amount uses the one price style', fam === '900', fam)

  // My bookings: a booking to open.
  const court = sql(`select id from courts where venue_slug = '${V}' and name = 'Court 2' limit 1`)
  pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
    values ('${PEOPLE.alice.id}', '${court}', current_date + 6, '07:00', '08:30', 90, 'confirmed', 64, 'card', 'look-test', 'pi_look') returning id`))
  await visit(p.page, '/mybookings')
  ok('closed rows have a round arrow button', await p.page.locator('[data-testid=booking-open-arrow]').count() > 0)
  const row = p.page.locator('[data-testid=booking-row]').last()
  await row.click()
  await p.page.locator('[data-testid=booking-open]').first().waitFor({ timeout: 8000 }).catch(() => {})
  const opened = p.page.locator('[data-testid=booking-open]').first()
  ok('open booking: where and price are on the ticket', await opened.locator('[data-testid=booking-ticket] [data-testid=booking-where]').count() === 1 && await opened.locator('[data-testid=booking-ticket] [data-testid=booking-price]').count() === 1)
  ok('…no separate Where box', !/^\s*Where\s*$/im.test(await opened.innerText()))
  ok('…Chat, Directions and Calendar sit in one bar, in that order', (await opened.locator('[data-testid=booking-bar]').innerText()).replace(/\d+/g, '').split(/\s+/).filter(Boolean).join(' ') === 'Chat Directions Calendar')
  ok('…and a round arrow on the ticket closes it', await opened.locator('[data-testid=booking-close]').isVisible())
  await opened.locator('[data-testid=booking-close]').click()
  ok('Close closes it', await p.page.locator('[data-testid=booking-close]').count() === 0)

  // "You're booked!": Tell your group (one button, no Calendar: that is in the booking), and a small ✕ (no Done).
  await visit(p.page, '/mybookings?payment=success')
  await p.page.locator('[data-testid=booked-celebration]').waitFor({ timeout: 8000 }).catch(() => {})
  const cel = p.page.locator('[data-testid=booked-celebration]')
  ok('after booking: one Tell your group (WhatsApp), and no Calendar', /wa\.me/.test(await cel.locator('[data-testid=booked-share]:visible').getAttribute('href') ?? '') && !/calendar/i.test(await cel.innerText()))
  ok('…and no Done button', !/\bDone\b/.test(await cel.innerText()))
  {
    // The WhatsApp message: message A, with a full link (https://…) that opens, not just "/c/…".
    const msg = decodeURIComponent((await cel.locator('[data-testid=booked-share]:visible').getAttribute('href') ?? '').split('text=')[1] ?? '')
    ok('…the message says when, where and has a full link', /^\*Padel, \w{3} \d+ \w{3} at \d+:\d\d [ap]m\*\n.+, .+\n\n/.test(msg) && !/\p{Extended_Pictographic}/u.test(msg) && /https?:\/\/[^\s]+\/(g|join)\/[\w-]+/.test(msg), msg)
    const gm = msg.match(/https?:\/\/[^\s]+\/g\/[\w-]+/)
    if (gm) {
      const html = await (await fetch(gm[0].replace(/^https?:\/\/[^/]+/, BASE))).text()
      ok('…the game link has a preview picture for WhatsApp', /property="og:image"[^>]+\/brand\/invite\.png/.test(html))
      const img = await fetch(BASE + '/brand/invite.png')
      ok('…and the picture loads', img.status === 200 && /image\/png/.test(img.headers.get('content-type') ?? ''))
    }
  }
  await cel.locator('[data-testid=booked-done]').click(); await p.page.waitForURL(u => !u.search.includes('payment'), { timeout: 8000 }).catch(() => {})
  ok('the ✕ puts it away', await p.page.locator('[data-testid=booked-celebration]').count() === 0)

  // Gift: hand it over yourself.
  sql(`insert into gift_cards (code, venue_slug, amount_cents, buyer_id, buyer_name, to_name, to_email, status, paid_at, expires_on)
    values ('PM-LOOK-TEST', '${V}', 5000, '${PEOPLE.alice.id}', 'Alice', 'Jonesy', 'jonesy@look.test', 'paid', now(), current_date + 1000)`)
  await visit(p.page, '/gift?sent=PM-LOOK-TEST')
  const share = p.page.locator('[data-testid=gift-share]')
  ok('gift bought: WhatsApp and Copy link', await share.locator('[data-testid=gift-whatsapp]').count() === 1 && await share.locator('[data-testid=gift-copy-link]').count() === 1)
  await share.locator('[data-testid=gift-copy-link]').click(); await p.page.waitForTimeout(500)
  ok('Copy link copies the gift link', /\/gift\/redeem\?code=PM-LOOK-TEST/.test(await p.page.evaluate(() => navigator.clipboard.readText()).catch(() => '')))

  // Open play: one button when there are no games, and the alerts switch.
  // Hide the club's open games for this check (put back at the end).
  hidden = sql(`select id from open_matches where status = 'open'`).split('\n').filter(Boolean)
  if (hidden.length) sql(`update open_matches set status = 'cancelled' where id in (${hidden.map(i => `'${i}'`).join(',')})`)
  await visit(p.page, '/find-a-game')
  ok('no games: it says so, with one Start my own button that opens booking with Open play on', await p.page.locator('a[href="/book?open=1"]:visible').count() === 1 && await p.page.locator('[data-testid=open-play-empty]').count() === 1 && await p.page.locator('[data-testid=start-open-game]').getAttribute('href') === '/book?open=1')
  await p.page.click('[data-testid=open-play-alerts]'); await p.page.waitForTimeout(800)
  ok('the alerts switch saves', sql(`select open_play_alerts from profiles where id = '${PEOPLE.alice.id}'`) === 't')

  // A new open game at Alice's club, around her level: she's told, once.
  const game = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.ben.id}', '${court}', current_date + 4, '19:00', '20:30', 90, 'confirmed', 64, 'card', 'look-test') returning id`))
  sql(`insert into open_matches (booking_id, organizer_id, venue_slug, court_id, date, start_time, end_time, skill_min, skill_max, notes) values ('${game}', '${PEOPLE.ben.id}', '${V}', '${court}', current_date + 4, '19:00', '20:30', 0, 7, 'look-test')`)
  const cron = () => fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json()).catch(() => ({}))
  const r1 = await cron()
  const alerts = () => Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.alice.id}' and type like 'open_play_alert%'`))
  ok('a player who asked is told about a new game', alerts() === 1, JSON.stringify(r1))
  ok('…the organiser is not', Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type like 'open_play_alert%'`)) === 0)
  await cron()
  ok('…and the same game is never announced twice', alerts() === 1)
  ok('no page errors', p.errors.length === 0, p.errors.join(' | '))
  await p.ctx.close()
} finally {
  clean()
  if (hidden.length) sql(`update open_matches set status = 'open' where id in (${hidden.map(i => `'${i}'`).join(',')})`)
}
await done(browser)
