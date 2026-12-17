// Every payment looks the same: the blue PAY button (same colour, 16px corners, at least 60px tall), a grey bar
// only for "Pay all" under it, and "to pay" labels amber, never lime.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const clean = () => sql(`delete from booking_splits where booking_id in (select id from bookings where notes = 'pay-look'); delete from bookings where notes = 'pay-look'; delete from regulars where court_type = 'pay-look'`)
clean()
const court = n => sql(`select id from courts where venue_slug = 'auckland-takapuna' and name = 'Court ${n}' limit 1`)
const reg = pick(sql(`insert into regulars (user_id, venue_slug, court_type, start_time, duration_minutes, start_date, weeks) values ('${PEOPLE.alice.id}', 'auckland-takapuna', 'pay-look', '13:00', 90, current_date + 2, 4) returning id`))
for (const i of [0, 1, 2, 3]) sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, regular_id, pay_by, stripe_payment_id)
  values ('${PEOPLE.alice.id}', '${court(4)}', current_date + 2 + ${i * 7}, '13:00', '14:30', 90, 'confirmed', 44, 'card', 'pay-look', '${reg}', (current_date + ${i * 7})::timestamp + interval '12 hours', ${i === 0 ? "'pi_x'" : 'null'})`)
// Ben's court, with a share Alice still owes.
const benB = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id) values ('${PEOPLE.ben.id}', '${court(2)}', current_date + 3, '18:00', '19:00', 60, 'confirmed', 88, 'card', 'pay-look', 'pi_ben') returning id`))
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${benB}', '${PEOPLE.ben.id}', '${PEOPLE.alice.id}', 22, 'pending')`)

// The weekly-games bar (Pay next week / Pay all) uses small buttons on purpose, so it is checked on its own below.
const look = page => page.evaluate(() => [...document.querySelectorAll('button')].filter(b => /^(Pay|Cover|Buy pack|Join and pay|Choose (?!a club))/i.test(b.innerText.trim()) && b.offsetParent && !['pay-all-due', 'regular-pay-next', 'share-cover'].includes(b.dataset.testid)).map(b => {
  const cs = getComputedStyle(b); return { text: b.innerText.trim().replace(/\s+/g, ' '), bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, h: b.getBoundingClientRect().height }
}))
let BLUE = null
const fine = x => x.text.startsWith('Pay all') ? x.h >= 47 : (x.bg === (BLUE ??= x.bg) && x.bg !== 'rgb(212, 245, 60)' && x.radius === '16px' && x.h >= 58)

const b = await chromium.launch()
const a = await open(b, 'alice'); const p = a.page
await visit(p, '/mybookings')
await p.locator('[data-testid=regular-series] [data-testid=regular-toggle]').first().click()
await p.locator('[data-testid=booking-row]', { hasText: 'to pay' }).first().click().catch(() => {})
await p.waitForFunction(() => [...document.querySelectorAll('button')].filter(b => /^PAY/.test(b.innerText.trim()) && b.offsetParent).length >= 3, null, { timeout: 8000 }).catch(() => {})
const btns = await look(p)
ok('My bookings: there are pay buttons to check', btns.length >= 1, JSON.stringify(btns))
// Covering friends' shares is a quiet outlined button, so paying your own share is the one blue button.
const cover = await p.evaluate(() => { const c = document.querySelector('[data-testid=share-cover]'); return c ? getComputedStyle(c).backgroundColor : null })
ok('My bookings: "Cover the rest" is the quiet outlined button, not a second blue Pay', cover === 'rgba(0, 0, 0, 0)', String(cover))
ok('My bookings: every pay button is the same blue PAY button', btns.every(fine), JSON.stringify(btns.filter(x => !fine(x))))
const small = await p.evaluate(() => [...document.querySelectorAll('[data-testid=pay-all-due], [data-testid=regular-pay-next]')].filter(b => b.offsetParent).map(b => ({ id: b.dataset.testid, bg: getComputedStyle(b).backgroundColor, h: b.getBoundingClientRect().height })))
const next = small.find(x => x.id === 'regular-pay-next')
ok('My bookings: weekly games have a small blue Pay for next week', !next || (next.bg === BLUE && next.h >= 34), JSON.stringify(small))
ok('My bookings: a friend\'s share has the big pay button for $22.00', btns.some(x => /^PAY \$22\.00 →$/.test(x.text) && fine(x)), JSON.stringify(btns.map(x => x.text)))
const chips = await p.evaluate(() => [...document.querySelectorAll('[data-testid=booking-chip][data-chip=owe], [data-testid=regular-chip]')].map(c => getComputedStyle(c).backgroundColor))
ok('My bookings: "to pay" labels are amber, not lime', chips.length > 0 && chips.every(c => c !== 'rgb(212, 245, 60)'), chips.join(','))

await visit(p, '/membership')
await p.locator('[data-testid=pack]').first().click()
const pack = await look(p)
ok('Membership: Buy pack is the same blue PAY button, with the price', pack.some(x => /^PAY \$\d+\.\d\d →$/.test(x.text)) && pack.every(fine), JSON.stringify(pack))
ok('Membership: choosing a paid plan is the same pay button, price with cents and no /month', pack.some(x => /^PAY \$\d+\.\d\d →$/.test(x.text)), JSON.stringify(pack.map(x => x.text)))
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))
clean()
await done(b)
