// The Board's day view is a true timeline: every hour is the same height on every day, and a booking is drawn from
// its exact start to its exact end (an 11:30 to 12:30 booking starts half way down the 11 am hour).
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const court = n => sql(`select id from courts where venue_slug = 'auckland-takapuna' and name = 'Court ${n}' order by created_at limit 1`)
const add = (c, from, to) => sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id) values ('${PEOPLE.alice.id}', '${court(c)}', (now() at time zone 'Pacific/Auckland')::date, '${from}', '${to}', ${(+to.slice(0, 2) * 60 + +to.slice(3)) - (+from.slice(0, 2) * 60 + +from.slice(3))}, 'confirmed', 70, 'card', 'pi_t') returning id`)
sql(`delete from bookings where date = (now() at time zone 'Pacific/Auckland')::date and user_id = '${PEOPLE.alice.id}' and stripe_payment_id = 'pi_t'`)
add(1, '11:30', '12:30'); add(2, '10:00', '11:30'); add(3, '15:00', '16:30'); add(4, '09:30', '10:00')

const b = await chromium.launch()
const o = await open(b, 'owner'); const p = o.page
await visit(p, '/admin?tab=board')
if ((await p.textContent('[data-testid=picker-here-club]')) !== 'Pacific Padel Takapuna') { await p.click('[data-testid=club-picker]'); await p.click('[data-testid=picker-club-auckland-takapuna]'); await p.waitForTimeout(600) }
await p.locator('button', { hasText: /^day$/i }).first().click(); await p.waitForTimeout(500)
const grid = () => p.evaluate(() => {
  const hours = [...document.querySelectorAll('[data-testid=day-hour]')].map(h => ({ label: h.textContent.trim(), top: h.getBoundingClientRect().top }))
  const blocks = [...document.querySelectorAll('[data-testid=day-block]')].map(x => ({ start: x.dataset.start, end: x.dataset.end, top: x.getBoundingClientRect().top, height: x.getBoundingClientRect().height }))
  return { hours, blocks }
})
const g = await grid()
const gaps = g.hours.slice(1).map((h, i) => Math.round(h.top - g.hours[i].top))
const HOUR = gaps[0]
ok('Every hour is the same height', gaps.length > 5 && gaps.every(x => x === HOUR), gaps.join(','))
const halves = await p.evaluate(() => { const col = document.querySelector('[data-testid=day-col]'); return [...col.querySelectorAll('[data-testid=day-slot]')].map(x => x.getBoundingClientRect()).map(r => ({ top: r.top, height: r.height })) })
ok('Two half hours to drop on in every hour, one under the other', halves.length === g.hours.length * 2 && halves.slice(1).every((h, i) => Math.abs(h.top - halves[i].top - HOUR / 2) <= 1) && halves[0].height >= 18, String(halves.length))
ok('The whole day fits on one computer screen', await p.evaluate(() => { const d = document.querySelector('[data-testid=day-timeline]').getBoundingClientRect(); return d.height <= 700 && d.width <= innerWidth }))
const short = await p.evaluate(() => { const x = document.querySelector('[data-testid=day-block][data-start="09:30"]'); if (!x) return null; const [a, b] = x.querySelectorAll('span'); return { same: Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top) < 6, fits: x.scrollHeight <= x.clientHeight + 1 } })
ok('A half-hour booking shows its name and time on one line', !!short && short.same && short.fits, JSON.stringify(short))
const pills = await p.evaluate(() => [...document.querySelectorAll('[data-testid=day-col]')].map(c => ({ taken: c.querySelectorAll('[data-taken=yes]').length, pills: c.querySelectorAll('[data-testid=day-pill]').length, slots: c.querySelectorAll('[data-testid=day-slot]').length })))
ok('Every free half hour is a pill, and a 90 minute game takes the place of three', pills[1].taken === 3 && pills[0].taken === 2 && pills[3].taken === 1 && pills.every(c => c.pills === c.slots - c.taken), JSON.stringify(pills))
const at = (label) => g.hours.find(h => h.label === label)?.top
const blk = (s) => g.blocks.find(x => x.start === s)
ok('11:30 booking starts half way down the 11 am hour', !!blk('11:30') && Math.abs(blk('11:30').top - (at('11 am') + HOUR / 2)) <= 4, `${blk('11:30')?.top} vs ${at('11 am') + HOUR / 2}`)
ok('10:00 to 11:30 booking is one and a half hours tall', !!blk('10:00') && Math.abs(blk('10:00').height - (1.5 * HOUR - 3)) <= 1 && Math.abs(blk('10:00').top - at('10 am')) <= 4)
ok('3:00 to 4:30 booking ends half way down the 4 pm hour', !!blk('15:00') && Math.abs(blk('15:00').top + blk('15:00').height - (at('4 pm') + HOUR / 2)) <= 6)
// Another day: the hours sit in exactly the same place.
await p.locator('[data-testid=strip-day]').nth(6).click(); await p.waitForTimeout(500)
const g2 = await grid()
ok('Changing day: every hour stays in the same place', g2.hours.length === g.hours.length && g2.hours.every((h, i) => Math.abs(h.top - g.hours[i].top) <= 1))
// Drag the 11:30 booking to Court 4 at 1:30 pm: it moves there, keeping its hour.
await p.locator('[data-testid=board-today]').click().catch(() => {}); await p.waitForTimeout(500)
const src = p.locator('[data-testid=day-block][data-start="11:30"]'), dst = p.locator('[data-slot="Court 4@13:30"]')
await dst.scrollIntoViewIfNeeded()
const dt = await p.evaluateHandle(() => new DataTransfer())
await src.dispatchEvent('dragstart', { dataTransfer: dt }); await dst.dispatchEvent('dragover', { dataTransfer: dt }); await dst.dispatchEvent('drop', { dataTransfer: dt })
await p.waitForTimeout(2500)
ok('Drag: the booking moves to Court 4, 1:30 to 2:30 pm', sql(`select c.name || ' ' || b.start_time || '-' || b.end_time from bookings b join courts c on c.id = b.court_id where b.user_id = '${PEOPLE.alice.id}' and b.date = (now() at time zone 'Pacific/Auckland')::date and b.start_time = '13:30'`) === 'Court 4 13:30:00-14:30:00')
ok('No page errors', o.errors.length === 0, o.errors.join(' | '))
// Leave nothing behind: later tests book their own games on these days.
sql(`delete from bookings where date = (now() at time zone 'Pacific/Auckland')::date and user_id = '${PEOPLE.alice.id}' and stripe_payment_id = 'pi_t'`)
await done(b)
