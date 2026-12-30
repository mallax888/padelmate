// Gift cards end to end. Alice gives Ben $50 at Takapuna (paid on the blue PAY button, sent straight away); Ben adds
// it to his account and books a court, paying only the rest by card; a card that covers a whole court books it with
// no card payment, and cancelling gives the credit back. Credit held for a booking nobody paid for comes back when the
// court is released. A card for a later day waits for that day. Owners see Sold, Used and Still owed in Reports; front
// desk and players can't read those figures.
import { chromium, open, visit, ok, done, PEOPLE, BASE, pickDay } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-F', '|', '-c', q]).toString().trim()
const waitFor = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 300)) } return fn() }
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from gift_card_uses where gift_card_id in (select id from gift_cards where buyer_id in ('${PEOPLE.alice.id}', '${PEOPLE.ben.id}') or redeemed_by = '${PEOPLE.ben.id}');
  delete from gift_cards where buyer_id in ('${PEOPLE.alice.id}', '${PEOPLE.ben.id}') or redeemed_by = '${PEOPLE.ben.id}';
  delete from bookings where user_id = '${PEOPLE.ben.id}' and date >= current_date and notes is null;
  delete from notifications where type = 'gift_card'`)
clean()
const phone = { viewport: { width: 390, height: 844 } }
const b = await chromium.launch()
const pay = async page => { await page.waitForURL(/localhost:12111\/pay\//, { timeout: 20000 }); const amount = await page.textContent('[data-testid=amount]'); return amount }

// Books 60 minutes at the given time on the 4th day shown, and stops on Check and pay.
async function toCheckout(page, time) {
  await visit(page, `/book?club=${CLUB}`)
  await pickDay(page, 3)
  await page.locator('[data-testid=length-dial]').nth(1).click()
  await page.getByRole('button', { name: new RegExp(`^${time}`) }).first().click()
  await page.click('[data-testid=court-continue]')
  for (let i = 0; i < 4; i++) {
    if (await page.locator('[data-testid=booking-pay-now], [data-testid=booking-gift-pay]').first().isVisible().catch(() => false)) break
    await page.click('[data-testid=confirm-continue]').catch(() => {})
    await page.waitForTimeout(300)
  }
}
const money = t => Number(String(t).match(/[\d.,]+/)?.[0].replace(/,/g, '') ?? NaN)

try {
  // ── 1. Alice buys Ben a $50 card ──
  const a = await open(b, 'alice', phone); const ap = a.page
  await visit(ap, '/home')
  const dec = /-12-(0[1-9]|1\d|2[0-5])$/.test(sql(`select to_char(now() at time zone 'Pacific/Auckland', 'YYYY-MM-DD')`))
  ok(`Home: the "Gift padel" Christmas card ${dec ? 'shows (1–25 December)' : 'is hidden outside 1–25 December'}`, (await ap.locator('[data-testid=give-padel]').count() > 0) === dec)
  await visit(ap, '/gift')
  ok('Gift cards: a Back button on the phone (it lives under More)', await ap.locator('[data-testid=top-back]').isVisible())
  ok('Gift cards is for buying: no code box and no balance, just the way to the wallet', await ap.locator('[data-testid=gift-add-code]').count() === 0 && await ap.locator('[data-testid=gift-wallet]').count() === 0 && await ap.locator('[data-testid=gift-got-code]').getAttribute('href') === '/wallet')
  ok('Gift cards: opens on her own club', /Takapuna/.test(await ap.locator('[data-testid=club-picker]').first().innerText()))
  await ap.click('[data-testid=gift-amount-50]')
  await ap.fill('[data-testid=gift-to-name]', 'Ben')
  await ap.fill('[data-testid=gift-to-email]', 'ben@test.nz')
  await ap.fill('[data-testid=gift-message]', "Merry Christmas! Let's play")
  if (dec) await ap.click('[data-testid=gift-when-now]')
  const giftPay = ap.locator('[data-testid=gift-pay]')
  ok('Gift cards: the blue PAY button says $50.00', /^PAY\s*\$50\.00$/i.test((await giftPay.innerText()).trim()), await giftPay.innerText())
  await giftPay.click()
  ok('Checkout: $50.00 to pay', (await pay(ap)).startsWith('50.00'))
  await ap.click('[data-testid=pay]')
  await ap.waitForURL(/\/gift\?sent=/, { timeout: 20000 })
  await ap.waitForSelector('[data-testid=gift-bought]')
  const card = sql(`select code, status, coalesce(sent_at::text, ''), expires_on - current_date, amount_cents from gift_cards where buyer_id = '${PEOPLE.alice.id}' order by created_at desc limit 1`).split('|')
  ok('Card: paid, emailed now, valid 3 years', card[1] === 'paid' && card[2] !== '' && Number(card[3]) >= 1095 && card[4] === '5000', card.join(' '))
  ok('Card: a code like PM-7KQ4-2XNB', /^PM-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(card[0]), card[0])
  ok('Back in the app: "Sent to Ben", with the card and its code', (await ap.locator('[data-testid=gift-bought]').innerText()).includes('Sent to Ben') && (await ap.locator('[data-testid=gift-bought]').innerText()).includes(card[0]))
  ok('Alice is told it is on its way', /on its way to ben@test\.nz/.test(sql(`select message from notifications where user_id = '${PEOPLE.alice.id}' and type = 'gift_card' order by created_at desc limit 1`)))
  const code = card[0]

  // ── 2. The link in the email, signed out and signed in ──
  const anon = await open(b, null, phone)
  await visit(anon.page, `/gift/redeem?code=${code}`)
  const anonText = await anon.page.locator('main').innerText()
  ok('Signed out: the card, the message, and "Add it to my account"', /\$50/.test(anonText) && /Merry Christmas/.test(anonText) && await anon.page.locator('[data-testid=gift-signup]').isVisible())
  ok('…which signs up first and comes back to the card', /\/auth\/signup\?next=%2Fgift%2Fredeem/.test(await anon.page.locator('[data-testid=gift-signup]').getAttribute('href')))
  await anon.ctx.close()

  const n = await open(b, 'ben', phone); const bp = n.page
  await visit(bp, `/gift/redeem?code=${code.toLowerCase()}`)
  await bp.click('[data-testid=gift-add]')
  await bp.waitForSelector('[data-testid=gift-added]')
  ok('Ben adds it: "$50 added", with Book a court', /\$50\.00 added/.test(await bp.locator('[data-testid=gift-added]').innerText()))
  ok('Card: now Ben\'s', sql(`select redeemed_by from gift_cards where code = '${code}'`) === PEOPLE.ben.id)
  const again = await a.page.evaluate(async c => (await fetch('/api/gift-cards/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) })).status, code)
  ok('Nobody else can add the same card', again === 409, String(again))

  // ── 3. Ben books: the gift credit comes off, he pays the rest ──
  await toCheckout(bp, '2:00 pm')
  const box = bp.locator('[data-testid=gift-at-checkout]')
  ok('Check and pay: "Use my Padel Wallet", on by itself, $50.00 to spend', await box.isVisible() && (await bp.getAttribute('[data-testid=gift-toggle]', 'aria-checked')) === 'true' && /\$50\.00 to spend/.test(await box.innerText()))
  const toPay = money(await bp.textContent('[data-testid=to-pay-line]'))
  ok('…Gift credit −$50.00, and the rest to pay', /−\$50\.00/.test(await bp.textContent('[data-testid=gift-line]')) && toPay > 0)
  ok('…the PAY button is the rest', money(await bp.locator('[data-testid=booking-pay-now]').innerText()) === toPay)
  await bp.click('[data-testid=gift-toggle]')
  const full = money(await bp.locator('[data-testid=booking-pay-now]').innerText())
  ok('Switched off: PAY the full price', Math.abs(full - toPay - 50) < 0.01, `${full} vs ${toPay}+50`)
  await bp.click('[data-testid=gift-toggle]')
  await bp.click('[data-testid=booking-pay-now]')
  ok('Checkout: only the rest goes on the card', money(await pay(bp)) === toPay)
  const bk1 = sql(`select id from bookings where user_id = '${PEOPLE.ben.id}' and status = 'confirmed' order by created_at desc limit 1`)
  ok('Credit held while he pays', sql(`select status || ':' || amount_cents from gift_card_uses where booking_id = '${bk1}'`) === 'held:5000')
  await bp.click('[data-testid=pay]'); await bp.waitForURL(/\/mybookings/, { timeout: 20000 })
  const settled = await waitFor(() => sql(`select coalesce(b.gift_cents, 0) || ':' || u.status from bookings b join gift_card_uses u on u.booking_id = b.id where b.id = '${bk1}' and b.stripe_payment_id is not null`))
  ok('Paid: the credit is used, and the booking says $50 of it was gift credit', settled === '5000:used', settled)

  // ── 4. A card that covers the whole court: no card payment at all ──
  sql(`insert into gift_cards (code, venue_slug, amount_cents, buyer_id, buyer_name, to_name, to_email, status, paid_at, expires_on, redeemed_by, redeemed_at)
       values ('PM-TEST-BIGG', '${CLUB}', 20000, '${PEOPLE.ben.id}', 'Ben', 'Ben', 'ben@test.nz', 'paid', now(), current_date + 1095, '${PEOPLE.ben.id}', now())`)
  await visit(bp, '/membership'); await bp.locator('[data-testid=plan-hero]').waitFor()
  ok('Membership is about plans: no wallet on it', await bp.locator('[data-testid=gift-balances]').count() === 0 && !/Padel Wallet/.test(await bp.locator('main').innerText()))
  await visit(bp, '/wallet')
  ok('Padel Wallet: $200 at Takapuna, and the one box for a gift card code', /\$200/.test(await bp.locator('[data-testid=wallet-hero]').innerText()) && await bp.locator('[data-testid=gift-add-code]').count() === 1)
  await toCheckout(bp, '3:00 pm')
  const lime = bp.locator('[data-testid=booking-gift-pay]')
  ok('Check and pay: the lime "Book it, paid from my wallet"', await lime.isVisible() && (await lime.innerText()).trim() === 'Book it, paid from my wallet' && await bp.locator('[data-testid=booking-pay-now]').count() === 0)
  await lime.click()
  await bp.waitForURL(/\/mybookings\?payment=success/, { timeout: 20000 })
  const bk2 = sql(`select id || '|' || payment_method || '|' || coalesce(gift_cents, 0) || '|' || round(price_nzd * 100) from bookings where user_id = '${PEOPLE.ben.id}' and status = 'confirmed' order by created_at desc limit 1`).split('|')
  ok('Booked, paid with gift credit: no card payment, the whole price in credit', bk2[1] === 'gift' && bk2[2] === bk2[3], bk2.join(' '))
  const left = await bp.evaluate(async () => (await (await fetch('/api/gift-cards')).json()).balances)
  ok('Credit left is $200 less the court', left.length === 1 && left[0].cents === 20000 - Number(bk2[3]), JSON.stringify(left))
  await visit(bp, '/mybookings')
  ok('My bookings: no "Payment pending" on it', !/Payment pending/.test(await bp.locator('main').innerText()))

  // ── 5. Cancelling with notice gives the credit back ──
  const cancel = await bp.evaluate(async id => (await fetch('/api/cancel-booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId: id }) })).json(), bk2[0])
  ok('Cancelled days ahead: all the gift credit comes back', cancel.giftBackCents === Number(bk2[3]) && cancel.isPaid === true, JSON.stringify(cancel))
  const after = await bp.evaluate(async () => (await (await fetch('/api/gift-cards')).json()).balances)
  ok('…$200.00 again', after[0]?.cents === 20000, JSON.stringify(after))
  ok('…and the booking records it as gift credit back', sql(`select refund_kind || ':' || refund_cents from bookings where id = '${bk2[0]}'`) === `gift:${bk2[3]}`)

  // ── 6. Credit held for a court nobody paid for comes back when it is released ──
  sql(`update gift_cards set amount_cents = 1000 where code = 'PM-TEST-BIGG'`) // $10 left: some of a court
  await toCheckout(bp, '4:00 pm')
  await bp.click('[data-testid=booking-pay-now]')
  await pay(bp)
  const bk3 = sql(`select id from bookings where user_id = '${PEOPLE.ben.id}' and status = 'confirmed' order by created_at desc limit 1`)
  ok('A hold is waiting on the unpaid booking', sql(`select count(*) from gift_card_uses where booking_id = '${bk3}' and status = 'held'`) === '1')
  sql(`update bookings set created_at = now() - interval '30 minutes' where id = '${bk3}'`)
  const cron = await fetch(`${BASE}/api/cron/release-unpaid-bookings`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json())
  ok('Released after 20 minutes: the court, and the held credit', sql(`select status from bookings where id = '${bk3}'`) === 'cancelled' && sql(`select count(*) from gift_card_uses where booking_id = '${bk3}' and status = 'held'`) === '0', JSON.stringify(cron))

  // ── 7. A card for a later day waits for that day ──
  await visit(ap, '/gift')
  await ap.click('[data-testid=gift-amount-other]'); await ap.fill('[data-testid=gift-amount-input]', '30')
  await ap.fill('[data-testid=gift-to-name]', 'Cara'); await ap.fill('[data-testid=gift-to-email]', 'cara@test.nz')
  await ap.click('[data-testid=gift-when-day]')
  const later = sql(`select to_char(current_date + 5, 'YYYY-MM-DD')`)
  await ap.fill('[data-testid=gift-day]', later)
  ok('Other amount: PAY $30.00', /\$30\.00/.test(await ap.locator('[data-testid=gift-pay]').innerText()))
  await ap.click('[data-testid=gift-pay]'); await pay(ap); await ap.click('[data-testid=pay]')
  await ap.waitForURL(/\/gift\?sent=/, { timeout: 20000 })
  const waiting = sql(`select id || '|' || status || '|' || coalesce(sent_at::text, '') || '|' || send_on from gift_cards where to_email = 'cara@test.nz' order by created_at desc limit 1`).split('|')
  ok('Paid, not sent yet, waiting for its day', waiting[1] === 'paid' && waiting[2] === '' && waiting[3] === later, waiting.join(' '))
  ok('Alice is told the day it goes', /will be emailed to cara@test\.nz on/.test(sql(`select message from notifications where user_id = '${PEOPLE.alice.id}' and type = 'gift_card' order by created_at desc limit 1`)))
  const early = await fetch(`${BASE}/api/cron/send-gift-cards`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json())
  ok('The gift card job leaves it until then', sql(`select coalesce(sent_at::text, '') from gift_cards where id = '${waiting[0]}'`) === '', JSON.stringify(early))
  sql(`update gift_cards set send_on = current_date - 1 where id = '${waiting[0]}'`)
  const sent = await fetch(`${BASE}/api/cron/send-gift-cards`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.json())
  ok('…and sends it on the day', sql(`select coalesce(sent_at::text, '') from gift_cards where id = '${waiting[0]}'`) !== '' && sent.sent >= 1, JSON.stringify(sent))
  const unsigned = await fetch(`${BASE}/api/cron/send-gift-cards`).then(r => r.status)
  ok('The job needs its secret', unsigned === 401, String(unsigned))

  // ── 8. Owners see the figures; front desk and players don't ──
  const o = await open(b, 'owner'); const op = o.page
  await visit(op, `/admin?tab=reports&venue=${CLUB}`)
  await op.waitForFunction(() => /sold/.test(document.querySelector('[data-testid=row-gift-value]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {})
  await op.click('[data-testid=row-gift]'); await op.waitForSelector('[data-testid=report-gift-cards]', { timeout: 15000 })
  const sold = await op.locator('[data-testid=gift-sold]').innerText(), owed = await op.locator('[data-testid=gift-owed]').innerText()
  ok('Takings: Sold, with how many cards', /\$\d/.test(sold) && /\d+ cards?/.test(sold), sold.replace(/\s+/g, ' '))
  ok('Takings: Used, on how many bookings', /on \d+ bookings?/.test(await op.locator('[data-testid=gift-used]').innerText()))
  ok('Takings: Still owed as court time', /Still owed as court time/.test(owed) && /Paid to you already/.test(await op.innerText('[data-testid=gift-sheet]')))
  sql(`update profiles set sees_money = false where email = 'desk@test.nz'`)
  const d = await open(b, 'desk')
  const deskStatus = await d.page.evaluate(async c => (await fetch(`/api/admin/gift-cards?venueSlug=${c}&from=2026-01-01&to=2026-12-31`)).status, CLUB)
  await visit(bp, '/home')
  const playerStatus = await bp.evaluate(async c => (await fetch(`/api/admin/gift-cards?venueSlug=${c}&from=2026-01-01&to=2026-12-31`)).status, CLUB)
  ok('A manager with the money off can\'t read gift card figures', deskStatus === 403, String(deskStatus))
  sql(`update profiles set sees_money = true where email = 'desk@test.nz'`)
  ok('Players can\'t either', playerStatus === 403, String(playerStatus))
  // ── 9. The owner can switch gift cards off for their club ──
  await visit(op, `/admin/setup?venue=${CLUB}&open=gifts`)
  const setting = op.locator('[data-testid=gift-cards-setting]')
  ok('Club settings: a Gift cards switch, on', await setting.isVisible() && (await setting.getByRole('switch').getAttribute('aria-checked')) === 'true')
  await setting.getByRole('switch').click()
  await op.waitForFunction(() => document.querySelector('[data-testid=gift-cards-setting] [role=switch]')?.getAttribute('aria-checked') === 'false', null, { timeout: 10000 }).catch(() => {})
  ok('Switched off: saved for the club', sql(`select gift_cards_on from venue_settings where venue_slug = '${CLUB}'`) === 'f')
  await visit(ap, '/home')
  ok('Off: no Christmas card on Home for its players', await ap.locator('[data-testid=give-padel]').count() === 0)
  // A player with no home club: their next game's club decides.
  const aliceHome = sql(`select coalesce(home_venue_slug, '') from profiles where id = '${PEOPLE.alice.id}'`)
  const aliceNext = sql(`select c.venue_slug from bookings b join courts c on c.id = b.court_id where b.user_id = '${PEOPLE.alice.id}' and b.status = 'confirmed' and b.date >= current_date order by b.date, b.start_time limit 1`)
  sql(`update profiles set home_venue_slug = null where id = '${PEOPLE.alice.id}'`)
  await visit(ap, '/home')
  ok(`Off: no card for a player without a home club whose next game is there${aliceNext === CLUB ? '' : ' (skipped: next game elsewhere)'}`, aliceNext !== CLUB || await ap.locator('[data-testid=give-padel]').count() === 0)
  sql(`update profiles set home_venue_slug = ${aliceHome ? `'${aliceHome}'` : 'null'} where id = '${PEOPLE.alice.id}'`)
  await visit(ap, '/gift')
  ok('Off: Gift padel says her club isn\'t selling them', await ap.locator('[data-testid=gift-own-off]').isVisible())
  ok('Off: the club isn\'t offered on Gift padel', !/Takapuna/.test(await ap.locator('[data-testid=club-picker]').first().innerText().catch(() => '')))
  const refused = await ap.evaluate(async c => (await fetch('/api/gift-cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, amount: 50, toName: 'X', toEmail: 'x@test.nz', when: 'now' }) })).status, CLUB)
  ok('Off: and can\'t be bought for it', refused === 400, String(refused))
  ok('Off: cards already sold still count', (await bp.evaluate(async () => (await (await fetch('/api/gift-cards')).json()).balances)).length === 1)
  const deskFlip = await d.page.evaluate(async c => (await fetch('/api/admin/venue-settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: c, giftCards: true }) })).status, CLUB)
  ok('Front desk can\'t flip the switch', deskFlip === 403, String(deskFlip))
  await visit(op, `/admin/setup?venue=${CLUB}&open=gifts`)
  await op.locator('[data-testid=gift-cards-setting]').getByRole('switch').click()
  await op.waitForFunction(() => document.querySelector('[data-testid=gift-cards-setting] [role=switch]')?.getAttribute('aria-checked') === 'true', null, { timeout: 10000 }).catch(() => {})
  ok('Switched back on', sql(`select gift_cards_on from venue_settings where venue_slug = '${CLUB}'`) === 't')
  ok('Errors: none on any page', [a, n, o, d].every(x => x.errors.length === 0), [a, n, o, d].flatMap(x => x.errors).join(' | '))
} finally {
  sql(`update venue_settings set gift_cards_on = true where venue_slug = '${CLUB}'`)
  clean()
  sql(`delete from gift_card_uses where gift_card_id in (select id from gift_cards where to_email = 'cara@test.nz'); delete from gift_cards where to_email = 'cara@test.nz'`)
}
await done(b)
