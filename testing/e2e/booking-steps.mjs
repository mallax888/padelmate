// Book a court, every step in the one look: no box around the question, which one it is, earlier answers in one small
// card. How long? says the price and a quarter of it, What time? says Peak or Off-peak under every
// time, a full time offers Notify me, and Check and pay adds up to the cent without repeating the ticket.
import { chromium, devices, open, visit, ok, done, PEOPLE, pickDay } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const V = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`, Q = n => `[data-testid=${n}]`, money = t => Number((String(t).match(/\$([\d,.]+)/) ?? [])[1]?.replace(',', ''))
// A weekday, so mornings are off-peak and evenings are peak.
const DAY = Number(sql(`select min(n) from generate_series(5, 9) n where extract(isodow from ${T} + n) < 6`))
const clean = () => sql(`delete from bookings where notes = 'booking-steps'`); clean()
const courts = sql(`select id from courts where venue_slug = '${V}' and is_active order by name`).split('\n')
courts.forEach(c => sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${PEOPLE.ben.id}', '${c}', ${T} + ${DAY}, '14:00', '15:00', 60, 'confirmed', 70, 'card', 'pi_steps', 'booking-steps')`))
const rates = sql(`select min(price_per_hour) || '|' || min(coalesce(price_per_hour_peak, price_per_hour)) from courts where venue_slug = '${V}' and is_active`).split('|').map(Number)
const b = await chromium.launch()
const a = await open(b, 'cara', { ...devices['iPhone SE'] }), p = a.page
const look = async name => {
  const o = await p.evaluate(() => { const q = document.querySelector('[data-testid=open-question]'), caps = [...document.querySelectorAll('[data-testid=book-column] *')].filter(e => e.offsetParent && getComputedStyle(e).textTransform === 'uppercase' && !e.closest('[data-testid=booking-pay-now]') && e.textContent.trim()).map(e => e.textContent.trim().slice(0, 20)); return { edge: getComputedStyle(q).borderTopWidth, text: q.innerText, caps, wide: document.documentElement.scrollWidth - innerWidth } })
  ok(`${name}: no box, says which question it is, no small capitals, fits the phone`, o.edge === '0px' && /\d of \d/.test(o.text) && o.caps.length === 0 && o.wide <= 0, JSON.stringify({ ...o, text: o.text.slice(0, 40) }))
}
await visit(p, `/book?club=${V}`); await look('When?')
await pickDay(p, DAY); await p.locator(Q('length-dial')).first().waitFor(); await look('How long?')
const hour = await p.locator(`${Q('length-dial')}[data-minutes="60"]`).innerText(), [cost, each] = hour.match(/\$[\d.]+/g).map(money)
ok('How long?: the price, and a quarter of it', cost === rates[0] && Math.abs(each * 4 - cost) < 0.05, hour.replace(/\s+/g, ' '))
await p.locator(`${Q('length-dial')}[data-minutes="60"]`).click(); await p.locator(Q('time-kind')).first().waitFor(); await look('What time?')
ok('Two answers so far, in one card, each with Change', await p.locator(`${Q('answered')} button`).count() === 2)
const at = async t => (await p.getByRole('button', { name: new RegExp(`^${t}`) }).first().innerText()).replace(/\s+/g, ' ')
ok('What time?: each time says Off-peak or Peak, with no price under it', /Off-peak/.test(await at('9:00 am')) && /⚡?\s*Peak/.test(await at('6:00 pm')) && !/Off/.test(await at('6:00 pm')) && !/\$/.test(await p.locator(Q('time-kind')).allInnerTexts().then(a => a.join())), `${await at('9:00 am')} | ${await at('6:00 pm')}`)
ok('…not split into morning and evening', !/Morning|Afternoon|Evening/.test(await p.locator(Q('open-question')).innerText()))
const full = p.getByRole('button', { name: /^2:00 pm is full/ })
ok('…a full time offers to tell you', /Notify me/.test(await full.innerText()))
await p.getByRole('button', { name: /^9:00 am/ }).first().click(); await p.locator(Q('court-picker')).waitFor(); await look('Which court?')
ok('…and the ticket still says the day', !/Pick a day/.test(await p.locator(Q('panel-day')).textContent()), await p.locator(Q('panel-day')).textContent())
ok('Any court comes first, then a row for every court, each Free or Booked', /^Any court/.test(await p.locator(`${Q('court-picker')} button`).first().innerText()) && (await p.locator('[data-testid^=court-tile-]').allInnerTexts()).length === courts.length && (await p.locator('[data-testid^=court-tile-]').allInnerTexts()).every(t => /(Free|Booked)/.test(t)) && await p.locator(Q('court-picker')).locator('[aria-pressed=true]').count() === 0)
await p.click(Q('court-any')); await p.locator(Q('who-me')).waitFor()
await p.click(Q('who-friends')); await p.getByLabel('Find a player to split with').fill('Ben'); await p.locator(Q('picker-player')).first().waitFor({ timeout: 10000 }); await p.locator(Q('picker-player')).first().click()
await p.click(Q('open-play-toggle')); await p.click(Q('confirm-continue')); await p.locator(Q('week-once')).waitFor(); await look('Same time every week?')
ok('Just this once is picked to start; the ticket says who’s in and that Open play is on', await p.locator(Q('week-once')).getAttribute('aria-checked') === 'true' && /You \+ /.test(await p.locator(Q('answered-players')).innerText()) && await p.locator(Q('ticket-open-play')).isVisible())
await p.click(Q('week-every')); await p.locator(Q('plan-week')).first().waitFor({ timeout: 10000 }); await p.locator(Q('plan-week')).first().click()
ok('Every week is 4 games: this one and 3 more, with no other lengths to pick', /4 games/.test(await p.locator(Q('week-every')).innerText()) && await p.locator(Q('plan-weeks')).evaluate(e => e.children.length) === 4 && await p.getByRole('radio', { name: /weeks$/ }).count() === 0)
ok('…the weeks are dated, and a tap skips one', /Skipped/.test(await p.locator(Q('plan-week')).first().innerText()))
await p.click(Q('week-once')); ok('…and back to just once', await p.locator(Q('plan-week')).count() === 0)
await p.click(Q('confirm-continue')); await p.locator(Q('pay-lines')).waitFor(); await look('Check and pay')
const [court, others, mine, pay] = await Promise.all(['pay-list-price', 'others-share', 'to-pay-line', 'booking-pay-now'].map(async t => money(await p.locator(Q(t)).innerText())))
ok('Check and pay adds up: the court, less what the friend pays, is what she pays', Math.abs(court - others - mine) < 0.005 && mine === pay, `${court} − ${others} = ${mine}, PAY ${pay}`)
ok('…says when the friend is asked, and the cancellation rule', /is asked for \$/.test(await p.locator(Q('pay-split-note')).innerText()) && /cancel/i.test(await p.locator(Q('cancel-rule')).innerText()))
ok('…and doesn’t repeat the club, day or time from the ticket', !/Takapuna|9:00/.test(await p.locator(Q('pay-lines')).innerText()))
ok('No page errors', a.errors.length === 0, a.errors.join(' | '))
clean()
await done(b)
