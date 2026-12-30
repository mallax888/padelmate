// First come, first serve: the booker pays their own spot and shares one link; paying (not tapping) takes a spot, and
// each spot is held for 10 minutes while someone pays. Later arrivals see who's in and how many are left; when it's
// full they're told; a payment that lands after the game filled is refunded. Free claiming of a paid spot is refused.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE, pickDay } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const refunds = async () => (await (await fetch('http://localhost:12111/test/refunds')).json()).length
const post = (page, path, body) => page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [path, body])
const payOnStripe = async page => { await page.waitForURL(/12111\/pay/, { timeout: 20000 }); await page.getByTestId('pay').click(); await page.waitForURL(/mybookings/, { timeout: 20000 }); await page.waitForTimeout(1200) }
const b = await chromium.launch()

// An empty wallet: credit from an earlier test's cancelled game could pay for all of this one.
sql(`delete from gift_card_uses where gift_card_id in (select id from gift_cards where redeemed_by = '${PEOPLE.cara.id}'); delete from gift_cards where redeemed_by = '${PEOPLE.cara.id}'`)
// 1. Cara books with "First come, first serve", 3 spots, and pays only her own spot.
const c = await open(b, 'cara', { ...devices['iPhone SE'] }); const cp = c.page
await visit(cp, '/book?club=auckland-takapuna')
await pickDay(cp, 5)
await cp.locator('[data-testid=length-dial]').nth(1).click()
await cp.getByRole('button', { name: /^8:00 am/ }).first().click()
await cp.click('[data-testid=court-continue]')
ok('Booking: "Who\'s playing?" offers First come, first serve', await cp.locator('[data-testid=who-fcfs]').isVisible())
await cp.click('[data-testid=who-fcfs]')
ok('It starts at 3 spots and says what each person pays', (await cp.locator('[data-testid=fcfs-spots]').innerText()) === '3' && /^\$[\d.]+$/.test((await cp.locator('[data-testid=who-fcfs-price]').innerText()).trim()) && /You pay \$[\d.]+ now/.test(await cp.locator('[data-testid=fcfs-box]').innerText()))
await cp.click('[data-testid=confirm-continue]')
if (await cp.locator('[data-testid=confirm-continue]').isVisible().catch(() => false)) await cp.click('[data-testid=confirm-continue]')
const payBtn = cp.locator('[data-testid=booking-pay-now]')
const myShare = Number(((await payBtn.innerText()).match(/\$([\d.]+)/) ?? [])[1])
await payBtn.click(); await payOnStripe(cp)
const bk = sql(`select id from bookings where user_id = '${PEOPLE.cara.id}' and stripe_payment_id is not null order by created_at desc limit 1`)
const price = Number(sql(`select price_nzd from bookings where id = '${bk}'`))
const tokens = sql(`select invite_token from booking_splits where booking_id = '${bk}' and invite_token is not null order by created_at`).split('\n').filter(Boolean)
ok('Paid: Cara paid only her quarter, and 3 open spots with links were made', tokens.length === 3 && Math.abs(myShare * 4 - price) < 0.05, `share ${myShare} of ${price}, ${tokens.length} spots`)
await cp.goto(`${BASE}/mybookings?open=${bk}`); await cp.waitForTimeout(1500)
ok('Her game shows First come, first serve with "3 spots left" and the share buttons', /3 spots left/.test(await cp.locator('[data-testid=fcfs-tile]').innerText().catch(() => '')) && /WhatsApp/.test(await cp.locator('[data-testid=fcfs-tile]').innerText().catch(() => '')))

// 2. Alice taps the link: sees Cara and 3 open spots, can't just claim it, pays and is in.
const a = await open(b, 'alice', { ...devices['iPhone SE'] }); const ap = a.page
await visit(ap, `/join/${tokens[0]}`)
ok('The link shows the game with Cara in and 3 open spots', /Cara/.test(await ap.locator('[data-testid=fc-ticket]').innerText()) && await ap.locator('[data-testid=fc-open-spot]').count() === 3)
ok('…"3 spots left · first come, first serve"', /3 spots left · first come, first serve/.test(await ap.locator('[data-testid=fc-left]').innerText()))
const claim = await post(ap, '/api/invites/claim', { token: tokens[0] })
ok('Taking a spot without paying is refused', claim.s === 402, JSON.stringify(claim))
const share = (await ap.locator('[data-testid=invite-join]').innerText()).replace(/\s+/g, ' ')
ok('One button: Pay & join with the price', /pay & join \$[\d.]+/i.test(share), share)
await ap.click('[data-testid=invite-join]'); await payOnStripe(ap)
ok('Alice paid: she has a spot, paid', sql(`select status from booking_splits where booking_id = '${bk}' and user_id = '${PEOPLE.alice.id}'`) === 'paid')
ok('…and Cara is told: "Alice paid and is in · 1 of 3 spots filled"', /paid and is in · 1 of 3 spots filled/.test(sql(`select message from notifications where user_id = '${PEOPLE.cara.id}' order by created_at desc limit 1`)))

// 3. Ben taps the same link (Alice's spot): he's moved to the next open spot and pays.
const bn = await open(b, 'ben', { ...devices['iPhone SE'] }); const bp = bn.page
await visit(bp, `/join/${tokens[0]}`)
ok('Same link for Ben: 2 spots left, Alice shown as in', /2 spots left/.test(await bp.locator('[data-testid=fc-left]').innerText()) && /Alice/.test(await bp.locator('[data-testid=fc-ticket]').innerText()))
await bp.click('[data-testid=invite-join]'); await payOnStripe(bp)
ok('Ben paid and is in', sql(`select status from booking_splits where booking_id = '${bk}' and user_id = '${PEOPLE.ben.id}'`) === 'paid')

// 4. Desk starts paying for the last spot (held for 10 minutes) but doesn't finish; the owner can't take it meanwhile.
const d = await open(b, 'desk', { ...devices['iPhone SE'] }); const dp = d.page
await visit(dp, `/join/${tokens[0]}`)
const held = await post(dp, '/api/invites/pay', { token: tokens[0] })
ok('Desk opens the payment page: the last spot is held for him', !!held.j.url && sql(`select count(*) from booking_splits where booking_id = '${bk}' and held_by = '${PEOPLE.desk.id}' and held_until > now() + interval '9 minutes'`) === '1', JSON.stringify(held).slice(0, 160))
const o = await open(b, 'owner', { ...devices['iPhone SE'] }); const op = o.page
await visit(op, `/join/${tokens[0]}`)
ok('Meanwhile the owner sees the last spot is being paid for, and no Pay button', await op.locator('[data-testid=fc-busy]').count() === 1 && await op.locator('[data-testid=invite-join]').count() === 0)
const busy = await post(op, '/api/invites/pay', { token: tokens[0] })
ok('…and can\'t start paying for it', busy.s === 409 && busy.j.busy === true, JSON.stringify(busy))

// 5. Desk's 10 minutes run out; the owner pays and takes it. The game is full.
sql(`update booking_splits set held_until = now() - interval '1 minute' where booking_id = '${bk}' and held_by = '${PEOPLE.desk.id}'`)
await visit(op, `/join/${tokens[0]}`)
await op.click('[data-testid=invite-join]'); await payOnStripe(op)
ok('The owner took the last spot once Desk\'s hold ran out', sql(`select status from booking_splits where booking_id = '${bk}' and user_id = '${PEOPLE.owner.id}'`) === 'paid')
ok('Cara is told her game is full', /Your game is full/.test(sql(`select message from notifications where user_id = '${PEOPLE.cara.id}' order by created_at desc limit 1`)))

// 6. Desk pays on his old page after all: the game filled, so it's refunded and he's told.
const before = await refunds()
await dp.goto(held.j.url); await dp.getByTestId('pay').click(); await dp.waitForTimeout(2500)
ok('A payment after the game filled is refunded', await refunds() === before + 1 && sql(`select count(*) from booking_splits where booking_id = '${bk}' and user_id = '${PEOPLE.desk.id}'`) === '0')
ok('…and Desk is told why', /filled up while you were paying.*refunded/.test(sql(`select message from notifications where user_id = '${PEOPLE.desk.id}' order by created_at desc limit 1`)))

// 7. Now the link says the game is full; Cara opening her own link is told to share it.
await visit(dp, `/join/${tokens[0]}`)
ok('The link now shows "Game full" with everyone in, and a way to find another game', await dp.locator('[data-testid=fc-full]').count() === 1 && await dp.locator('[data-testid=fc-taken]').count() === 4 && await dp.locator('[data-testid=fc-find]').count() === 1)
await visit(cp, `/join/${tokens[0]}`)
ok('Cara opening her own link is told to send it to her group', /your own invite/i.test(await cp.locator('body').innerText()))
await cp.goto(`${BASE}/mybookings?open=${bk}`); await cp.waitForTimeout(1500)
ok('Her game no longer shows open spots', await cp.locator('[data-testid=fcfs-tile]').count() === 0)
const wide = await dp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
ok('Fits an iPhone SE', !wide)
ok('No page errors', [c, a, bn, d, o].every(x => x.errors.length === 0), [c, a, bn, d, o].flatMap(x => x.errors).join(' | '))
await done(b)
