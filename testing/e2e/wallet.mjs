// Padel Wallet, with the money followed all the way: cancel to wallet or card, change to a cheaper or dearer time (wallet,
// card, or both), friends' shares, packs, sending to a mate, and nothing ever given back twice.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`, R = 'set session_replication_role = replica;', { alice, ben, cara } = PEOPLE, N = 11, NOTE = 'wallet-test'
const day = n => sql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`), refunds = async () => (await (await fetch('http://localhost:12111/test/refunds')).json())
const mine = `(select id from bookings where notes = '${NOTE}')`
const wipe = () => sql(`${R} delete from booking_changes where booking_id in ${mine}; delete from gift_card_uses where gift_card_id in (select id from gift_cards where redeemed_by in ('${alice.id}', '${ben.id}', '${cara.id}')); delete from gift_cards where redeemed_by in ('${alice.id}', '${ben.id}', '${cara.id}'); delete from wallet_packs where venue_slug = '${C}'; delete from booking_splits where booking_id in ${mine}; delete from notifications where type like 'wallet%' or type like 'refund%' or type like 'booking_rescheduled%'; delete from game_chat_messages where booking_id in ${mine}; delete from bookings where notes = '${NOTE}'`)
wipe()
// The club's own courts, all one price: $60 an hour, $80 at peak, so a cheaper and a dearer time are certain.
const was = sql(`select string_agg(id || '|' || price_per_hour || '|' || coalesce(price_per_hour_peak::text, 'null') || '|' || is_active, ',') from courts where venue_slug = '${C}'`)
sql(`update courts set price_per_hour = 60, price_per_hour_peak = 80 where venue_slug = '${C}'; update courts set is_active = false where venue_slug = '${C}' and name !~ '^Court [1-4]$'`)
const cs = sql(`select id from courts where venue_slug = '${C}' and is_active order by name`).split('\n'), tier = sql(`select membership_tier || '|' || coalesce(home_venue_slug, '') from profiles where id = '${alice.id}'`).split('|')
sql(`${R} update profiles set membership_tier = 'casual', home_venue_slug = '${C}' where id in ('${alice.id}', '${ben.id}'); delete from bookings where court_id in (${cs.map(c => `'${c}'`).join(',')}) and date between ${T} + ${N - 1} and ${T} + ${N + 6}`)
// A weekday, so 18:00 is peak and 10:00 isn't.
let W = N; while ([0, 6].includes(new Date(day(W) + 'T12:00:00Z').getUTCDay())) W++
let pi = 0
const book = (o = {}) => { const p = `pi_wallet_${process.pid}_${++pi}`; const id = sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes${o.gift ? ', gift_cents' : ''}) values ('${alice.id}', '${cs[o.court ?? 0]}', ${T} + ${W}, '${o.at ?? '18:00'}', '${o.to ?? '19:00'}', 60, 'confirmed', ${o.price ?? 80}, '${o.gift ? 'gift' : 'card'}', ${o.unpaid || o.gift ? 'null' : `'${p}'`}, '${NOTE}'${o.gift ? `, ${o.gift}` : ''}) returning id`); return { id, p } }
const at = id => sql(`select left(start_time::text, 5) || ' ' || price_nzd::numeric(8,2) || ' ' || status from bookings where id = '${id}'`)
const bal = who => Number(sql(`select coalesce(sum(g.amount_cents - coalesce((select sum(u.amount_cents) from gift_card_uses u where u.gift_card_id = g.id and u.status in ('held','used','sent')), 0)), 0) from gift_cards g where redeemed_by = '${who}' and status = 'paid'`))
const give = (who, cents, days = 300) => sql(`insert into gift_cards (code, venue_slug, amount_cents, to_name, to_email, status, paid_at, sent_at, redeemed_by, redeemed_at, expires_on, source, buyer_name) values ('T' || gen_random_uuid(), '${C}', ${cents}, 'x', 'x', 'paid', now(), now(), '${who}', now(), ${T} + ${days}, 'sold', 'Cara Host')`)
const b = await chromium.launch(), PHONE = { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' }
const pic = async (p, n, full = false) => { if (process.env.PICS) { await p.waitForTimeout(450); console.log(`PIC|${n}|` + (await p.screenshot({ fullPage: full })).toString('base64')) } }
const post = (p, u, x) => p.evaluate(async ([v, y]) => { const r = await fetch(v, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(y) }); return { status: r.status, ...(await r.json().catch(() => ({}))) } }, [u, x])
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), given = (all, p) => all.filter(r => r.payment_intent === p)
try {
  const s = await open(b, 'alice', PHONE), p = s.page, d = day(W), change = '/api/reschedule-booking', cancel = '/api/cancel-booking'

  // ── Cancel in time: wallet or card ──
  let g = book(), r = await post(p, cancel, { bookingId: g.id, moneyTo: 'wallet' }), out = await refunds()
  ok('Cancel in time, to the wallet: all $80 is there, and nothing goes to the card', r.walletCents === 8000 && bal(alice.id) === 8000 && given(out, g.p).length === 0, JSON.stringify(r))
  r = await post(p, cancel, { bookingId: g.id, moneyTo: 'card' }); ok('…cancelling again gives nothing more', r.status === 400 && bal(alice.id) === 8000 && given(await refunds(), g.p).length === 0)
  ok('…it lasts a year', sql(`select (expires_on - ${T}) between 364 and 367 from gift_cards where redeemed_by = '${alice.id}'`) === 't')
  g = book(); r = await post(p, cancel, { bookingId: g.id }); out = await refunds()
  ok('Cancel in time, to the card: refunded, wallet unchanged', given(out, g.p).length === 1 && r.walletCents === 0 && bal(alice.id) === 8000, JSON.stringify(given(out, g.p)))
  g = book(); sql(`${R} update bookings set (date, start_time, end_time) = (select x.d, x.s, x.e from (select ${T} d, time '23:00' s, time '24:00' e, true today union all select ${T} + 1, '05:00', '06:00', false) x where x.today = (extract(hour from now() at time zone 'Pacific/Auckland') < 22)) where id = '${g.id}'`); r = await post(p, cancel, { bookingId: g.id, moneyTo: 'wallet' }) // tonight at 11, or 5 am tomorrow when the test runs after 10 at night
  ok('Cancel late: half, as credit they can spend', r.creditAmount === 40 && bal(alice.id) === 12000, JSON.stringify(r)); wipe()

  // ── Change to a cheaper time ──
  g = book(); r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '10:00' })
  ok('A cheaper time without saying so: refused, with the amount, and nothing moves', r.status === 409 && r.cents === -2000 && /\$20\.00 back/.test(r.error) && at(g.id) === '18:00 80.00 confirmed', JSON.stringify(r))
  r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '10:00', agreedCents: -2000, moneyTo: 'wallet' })
  ok('…agreed, to the wallet: it moves, the price drops, $20 in the wallet', r.success && r.backTo === 'wallet' && at(g.id) === '10:00 60.00 confirmed' && bal(alice.id) === 2000 && given(await refunds(), g.p).length === 0, `${JSON.stringify(r)} ${at(g.id)}`)
  r = await post(p, cancel, { bookingId: g.id }); out = given(await refunds(), g.p)
  ok('…then cancelled to the card: only the $60 left goes back, never the $20 twice', out.length === 1 && out[0].amount === 6000 && bal(alice.id) === 2000, JSON.stringify(out)); wipe()
  g = book(); r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '10:00', agreedCents: -2000, moneyTo: 'card' }); out = given(await refunds(), g.p)
  ok('To the card instead: $20 back on it, wallet empty', r.backTo === 'card' && out.length === 1 && out[0].amount === 2000 && bal(alice.id) === 0, JSON.stringify(out))
  r = await post(p, cancel, { bookingId: g.id, moneyTo: 'wallet' }); ok('…then cancelled to the wallet: the other $60', r.walletCents === 6000 && bal(alice.id) === 6000 && given(await refunds(), g.p).length === 1, JSON.stringify(r)); wipe()
  g = book(); const two = await Promise.all([1, 2].map(() => post(p, change, { bookingId: g.id, newDate: d, newStartTime: '10:00', agreedCents: -2000, moneyTo: 'wallet' })))
  ok('Tapped twice at once: it moves once and pays back once', two.filter(x => x.success).length === 1 && bal(alice.id) === 2000, JSON.stringify(two)); wipe()

  // ── Friends ──
  g = book(); sql(`${R} insert into booking_splits (booking_id, user_id, invited_by, amount_nzd, status, stripe_payment_id) values ('${g.id}', '${ben.id}', '${alice.id}', 40, 'paid', '${g.p}_ben')`)
  r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '10:00', agreedCents: -1000, moneyTo: 'wallet' }); out = given(await refunds(), `${g.p}_ben`)
  ok('Cheaper with a friend who has paid: $10 each back, the friend\'s to their card, and they are told', r.success && bal(alice.id) === 1000 && out.length === 1 && out[0].amount === 1000 && /\$10\.00 is going back to your card/.test(sql(`select message from notifications where user_id = '${ben.id}' and type like 'refund%'`)), `${JSON.stringify(r)} ${JSON.stringify(out)}`)
  r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '18:00' }); ok('Back to the dearer time: the booker is asked for all of it, the friend for nothing', r.status === 409 && r.cents === 2000, JSON.stringify(r)); wipe()

  // ── Change to a dearer time ──
  g = book({ at: '10:00', to: '11:00', price: 60 }); give(alice.id, 5000)
  r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '18:00', agreedCents: 2000 })
  ok('Dearer, enough in the wallet: paid from it, and it moves', r.success && r.paidCents === 2000 && at(g.id) === '18:00 80.00 confirmed' && bal(alice.id) === 3000, `${JSON.stringify(r)} ${at(g.id)}`)
  r = await post(p, cancel, { bookingId: g.id }); out = given(await refunds(), g.p)
  ok('…then cancelled: $60 to the card, the $20 back in the wallet', out.length === 1 && (out[0].amount === null || out[0].amount === 6000) && bal(alice.id) === 5000, `${JSON.stringify(out)} ${bal(alice.id)}`); wipe()

  // On the phone: pick, see the price, part wallet, part card.
  g = book({ at: '10:00', to: '11:00', price: 60 }); give(alice.id, 500); book({ court: 1, at: '10:30', to: '11:30' })
  const chooser = async (id, start, n) => { await visit(p, `/mybookings?open=${id}`); await p.locator('[data-testid=booking-reschedule]:visible').first().click(); const x = p.locator('[data-testid=change-booking]'); await x.locator('[data-testid=change-row]').first().waitFor(); if (n !== undefined) await x.locator(`[data-start="${start}"] [data-testid=change-court]`).nth(n).click(); return x }
  let x = await chooser(g.id); await pic(p, 'list')
  ok('Change booking: its own court and a taken one are crossed out at the same time', await x.locator('[data-start="10:00"] [data-testid=change-court]').nth(0).isDisabled() && await x.locator('[data-start="10:00"] [data-testid=change-court]').nth(1).isDisabled() && await x.locator('[data-start="10:00"] [data-testid=change-court]').nth(2).isEnabled())
  ok('…each time says what it means for the price', /Same price/.test(await x.locator('[data-start="10:00"]').innerText()) && /\$20 more/.test(await x.locator('[data-start="18:00"]').innerText()), await x.locator('[data-start="18:00"]').innerText())
  ok('…and it all fits', await fits(p) && await x.evaluate(e => e.scrollWidth <= e.clientWidth + 1))
  await x.locator('[data-start="18:00"] [data-testid=change-court]').nth(2).click(); await x.locator('[data-testid=sheet-action]').click()
  const m = p.locator('[data-testid=change-money]'); await m.waitFor(); await pic(p, 'dearer')
  ok('Dearer: $5 from the wallet, $15 left to pay by card', /\$15 left to pay/.test(await m.innerText()) && /\$15\.00/.test(await m.locator('[data-testid=change-pay]').innerText()), await m.innerText())
  await m.locator('[data-testid=change-pay]').click(); await p.waitForURL(/12111/); ok('…nothing has moved before they pay', at(g.id) === '10:00 60.00 confirmed' && await p.getByTestId('amount').innerText() === '15.00 NZD', at(g.id))
  await p.getByTestId('pay').click(); await p.waitForURL(/mybookings/); await p.waitForTimeout(600)
  ok('Paid: it moves to Court 3 at 6:00 pm, and the wallet is spent', at(g.id) === '18:00 80.00 confirmed' && sql(`select court_id from bookings where id = '${g.id}'`) === cs[2] && bal(alice.id) === 0, `${at(g.id)} ${bal(alice.id)}`)
  const chg = sql(`select stripe_payment_id from booking_changes where booking_id = '${g.id}' and status = 'done'`)
  await visit(p, '/mybookings'); r = await post(p, cancel, { bookingId: g.id }); out = await refunds()
  ok('…cancelled later: both payments go back, and the $5 to the wallet', given(out, g.p).length === 1 && given(out, chg).length === 1 && given(out, chg)[0].amount === 1500 && bal(alice.id) === 500, JSON.stringify([given(out, g.p), given(out, chg), bal(alice.id)])); wipe()

  // The time goes while they are paying.
  g = book({ at: '10:00', to: '11:00', price: 60 }); give(alice.id, 500); r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '18:00', agreedCents: 2000 }); ok('(a payment page opens)', !!r.url && bal(alice.id) === 0, JSON.stringify(r))
  book({ at: '18:00', to: '19:00' }); await p.goto(r.url); await p.getByTestId('pay').click(); await p.waitForURL(/mybookings/); await p.waitForTimeout(600)
  const lost = sql(`select stripe_payment_id || '|' || status from booking_changes where booking_id = '${g.id}'`).split('|')
  ok('Taken while they paid: the booking stays, the card is refunded, the credit is back, and they are told', at(g.id) === '10:00 60.00 confirmed' && lost[1] === 'refunded' && given(await refunds(), lost[0]).length === 1 && bal(alice.id) === 500 && /refunded you in full/.test(sql(`select string_agg(message, ' ') from notifications where user_id = '${alice.id}' and type like 'booking_rescheduled%'`)), `${at(g.id)} ${lost}`); wipe()
  // A page nobody finishes.
  g = book({ at: '10:00', to: '11:00', price: 60 }); give(alice.id, 500); await visit(p, '/mybookings'); await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '18:00', agreedCents: 2000 }); sql(`update booking_changes set created_at = now() - interval '45 minutes' where booking_id = '${g.id}'`)
  await fetch(`${BASE}/api/cron/release-unpaid-bookings`, { headers: { authorization: 'Bearer cron_test_padelmate' } }); ok('A payment page left open: the credit held for it comes back', bal(alice.id) === 500 && at(g.id).startsWith('10:00'), String(bal(alice.id))); wipe()
  // Paid for with credit in the first place.
  give(alice.id, 8000); g = book({ gift: 8000 }); sql(`insert into gift_card_uses (gift_card_id, booking_id, user_id, amount_cents, status) select id, '${g.id}', '${alice.id}', 8000, 'used' from gift_cards where redeemed_by = '${alice.id}'`)
  await visit(p, '/mybookings'); r = await post(p, change, { bookingId: g.id, newDate: d, newStartTime: '10:00', agreedCents: -2000, moneyTo: 'card' }); ok('Paid from the wallet: a saving goes back there, whatever they ask, and never to a card', r.backTo === 'wallet' && bal(alice.id) === 2000 && sql(`select gift_cents from bookings where id = '${g.id}'`) === '6000', JSON.stringify(r)); wipe()

  // ── The money-back choice, on the phone ──
  g = book(); x = await chooser(g.id, '10:00', 1).catch(async () => null)
  if (!x) { x = p.locator('[data-testid=change-booking]') }
  if (await x.getByText('Earlier times').count()) await x.getByText('Earlier times').click()
  await x.locator('[data-start="10:00"] [data-testid=change-court]').nth(1).click(); await pic(p, 'cheaper-list'); await x.locator('[data-testid=sheet-action]').click(); await m.waitFor(); await pic(p, 'cheaper')
  ok('Cheaper: "Where should $20.00 go?", the wallet picked, two choices', /Where should \$[\d.]+ go\?/.test(await m.innerText()) && await m.locator('[role=radio]').count() === 2 && await m.locator('[data-testid=money-wallet]').getAttribute('aria-checked') === 'true')
  await m.locator('[data-testid=sheet-action]').click(); await p.locator('[data-testid=changed-toast]').waitFor(); ok('…changed, and it says where the $20 is', /\$20 is in your Padel Wallet/.test(await p.locator('[data-testid=changed-toast]').innerText()) && at(g.id).startsWith('10:00 60.00'), await p.locator('[data-testid=changed-toast]').innerText())
  await visit(p, `/mybookings?open=${g.id}`); await p.locator('[data-testid=booking-cancel]:visible').first().click(); const y = p.locator('[data-testid=cancel-money]'); await y.waitFor(); await pic(p, 'cancel')
  await y.locator('[data-testid=money-card]').click(); await y.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1500); ok('Cancel booking: the same two choices, and the card gets it', at(g.id).endsWith('cancelled') && given(await refunds(), g.p).at(-1)?.amount === 6000, at(g.id)); wipe()

  // ── Packs ──
  const own = (await open(b, 'owner', { ...PHONE })).page, desk = (await open(b, 'desk')).page
  r = await post(desk, '/api/admin/packs', { venueSlug: C, packs: [] }); ok('A manager can\'t change packs', r.status === 403)
  r = await post(own, '/api/admin/packs', { venueSlug: C, packs: [{ pay: 100, get: 1100, on: true }] }); ok('A slip of the finger ($1,100 for $100) is caught', r.status === 400 && /The most for 100 is 150/.test(r.error), JSON.stringify(r))
  r = await post(own, '/api/admin/packs', { venueSlug: C, packs: [{ pay: 50, get: 53, on: true }, { pay: 100, get: 110, on: true }, { pay: 200, get: 230, on: true }, { pay: 500, get: 600, on: false }] }); ok('The owner saves packs', r.ok === true, JSON.stringify(r))
  await visit(p, '/wallet'); ok('The wallet: a balance, and packs offered', await p.locator('[data-testid=wallet-balance]').innerText() === '$0.' && await p.locator('[data-testid=wallet-packs]').isVisible() && await p.locator('[data-testid=wallet-send]').count() === 0, await p.locator('[data-testid=wallet-balance]').innerText())
  await p.locator('[data-testid=wallet-packs]').click(); const k = p.locator('[data-testid=pack-sheet]'); await k.waitFor(); await pic(p, 'packs')
  ok('…only the ones on sale, the middle one picked', await k.locator('[data-testid=pack-row]').count() === 3 && /\$100\.00/.test(await k.locator('[data-testid=pack-pay]').innerText()))
  await k.locator('[data-testid=pack-pay]').click(); await p.waitForURL(/12111/); const paid = await p.getByTestId('amount').innerText(), url = p.url(); await p.getByTestId('pay').click(); await p.waitForURL(/wallet/); await p.waitForTimeout(2200)
  ok('Pay $100: $110 in the wallet, for 3 years', paid === '100.00 NZD' && bal(alice.id) === 11000 && await p.locator('[data-testid=wallet-balance]').innerText() === '$110.' && sql(`select (expires_on - ${T}) > 1090 from gift_cards where source = 'pack' and redeemed_by = '${alice.id}'`) === 't', `${paid} ${bal(alice.id)} ${await p.locator('[data-testid=wallet-balance]').innerText()}`)
  await p.goto(url); await p.getByTestId('pay').click(); await p.waitForTimeout(800); ok('…the same payment told twice adds nothing', bal(alice.id) === 11000)
  await visit(own, `/admin/setup?venue=${C}`); await own.locator('[data-testid*=packs]:visible, button:has-text("Packs"):visible').first().click(); await own.locator('[data-testid=packs-settings]').waitFor(); await pic(own, 'club')
  ok('Club settings: what each pack gives, and $100 paid up front this month', /\$100 paid up front/.test(await own.locator('[data-testid=pack-stats]').innerText()) && /1 pack sold · \$110 of credit/.test(await own.locator('[data-testid=pack-stats]').innerText()) && await fits(own), await own.locator('[data-testid=pack-stats]').innerText())

  // ── Send to a mate ──
  give(alice.id, 1000, 20); await visit(p, '/wallet'); await p.locator('[data-testid=wallet-send]').click(); const z = p.locator('[data-testid=send-sheet]'); await z.waitFor()
  if (!await z.locator('[data-testid=send-search]').count()) await z.locator('[data-testid=send-find]').click()
  await z.locator('[data-testid=send-search]').fill('Ben'); await z.locator('[data-testid=send-found]').first().click(); await z.locator('[data-testid=send-pick]').filter({ hasText: '$20' }).click(); await z.locator('[data-testid=send-message]').fill('First one\'s on me'); await pic(p, 'send')
  await z.locator('[data-testid=sheet-action]').click(); await p.waitForTimeout(1500)
  ok('Send Ben $20: it leaves one wallet and lands in the other, and he is told', bal(alice.id) === 10000 && bal(ben.id) === 2000 && /sent you \$20\.00 to play with at .*First one's on me/.test(sql(`select message from notifications where user_id = '${ben.id}' and type like 'wallet%'`)), `${bal(alice.id)} ${bal(ben.id)}`)
  ok('…the credit that runs out first goes first, and keeps its date', sql(`select string_agg(amount_cents || ':' || (expires_on - ${T} < 30), ',' order by expires_on) from gift_cards where redeemed_by = '${ben.id}'`) === '1000:true,1000:false', sql(`select string_agg(amount_cents || ':' || expires_on, ',') from gift_cards where redeemed_by = '${ben.id}'`))
  const send = o => post(p, '/api/wallet/send', { venueSlug: C, toId: ben.id, cents: 1000, ...o })
  ok('More than they have, to themselves, a minus, or a stranger\'s club: refused, and nothing moves', (await Promise.all([send({ cents: 10001 }), send({ toId: alice.id }), send({ cents: -500 }), send({ cents: 10.5 }), send({ toId: '00000000-0000-0000-0000-000000000000' }), send({ venueSlug: 'nowhere' })])).every(q => q.status >= 400) && bal(alice.id) === 10000 && bal(ben.id) === 2000)
  const race = await Promise.all([1, 2, 3].map(() => send({ cents: 6000 }))); ok('Sent three times at once with enough for one: one goes', race.filter(q => q.ok).length === 1 && bal(alice.id) === 4000 && bal(ben.id) === 8000, `${JSON.stringify(race)} ${bal(alice.id)}`)
  await visit(p, '/wallet'); await p.waitForTimeout(300); await pic(p, 'wallet', true); const rows = await p.locator('[data-testid=wallet-history]').innerText()
  ok('What happened: the pack, the gift and what was sent', /Pack[\s\S]*\+\$110/.test(rows) && /Gift from Cara/.test(rows) && /Sent to Ben/.test(rows) && await fits(p), rows)
  const small = (await open(b, 'alice', { ...PHONE, viewport: { width: 320, height: 568 } })).page; await visit(small, '/wallet'); ok('Smallest phone: the wallet fits', await fits(small) && await small.locator('[data-testid=wallet-send]').evaluate(e => e.scrollWidth <= e.clientWidth + 1)); await pic(small, 'small')
  const wide = (await open(b, 'alice', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark', timezoneId: 'Pacific/Auckland' })).page; await visit(wide, '/wallet'); await pic(wide, 'wide')

  // ── Running out ──
  sql(`delete from notifications where type like 'wallet%'; update gift_cards set warned_at = null; update gift_cards set expires_on = ${T} + 20 where redeemed_by = '${alice.id}'`)
  const cron = () => fetch(`${BASE}/api/cron/release-unpaid-bookings`, { headers: { authorization: 'Bearer cron_test_padelmate' } }), h = Number(sql(`select extract(hour from now() at time zone 'Pacific/Auckland')`)); await cron(); await cron()
  const told = Number(sql(`select count(*) from notifications where user_id = '${alice.id}' and type like 'wallet%' and message like '%runs out%' or message like '%run out%' and user_id = '${alice.id}'`)); ok('Credit about to run out: told once, and only in the daytime', h >= 9 && h < 20 ? told === 1 : told === 0, `${h}h ${told}`)
  sql(`update gift_cards set expires_on = ${T} - 2 where redeemed_by = '${alice.id}'`); await visit(p, '/wallet'); ok('Run out: it can\'t be spent, and the wallet says so', await p.locator('[data-testid=wallet-balance]').innerText() === '$0.' && /Ran out/.test(await p.locator('[data-testid=wallet-history]').innerText()))
  const stranger = await post((await open(b, 'cara')).page, change, { bookingId: book().id, newDate: d, newStartTime: '10:00', agreedCents: -2000 }); ok('Nobody can change someone else\'s booking', stranger.status === 404)
  ok('No errors on the page', s.errors.length === 0, JSON.stringify(s.errors).slice(0, 300))
} catch (e) { ok('Ran to the end', false, String(e.stack ?? e).slice(0, 900)) } finally {
  wipe(); for (const c of was.split(',')) { const [id, a, q, on] = c.split('|'); sql(`update courts set price_per_hour = ${a}, price_per_hour_peak = ${q}, is_active = ${on} where id = '${id}'`) }
  sql(`${R} update profiles set membership_tier = '${tier[0]}', home_venue_slug = ${tier[1] ? `'${tier[1]}'` : 'null'} where id = '${alice.id}'`)
}
await done(b)
