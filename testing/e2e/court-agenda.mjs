// A court's briefing on Today (Day agenda): a ring for how full it is, its numbers, and the rest of the day as a list —
// games as cards, open stretches with the one thing worth doing — plus Block the court and Day board. Computer and phone.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from bookings where notes = 'agenda-test'`)
clean()
// A game late tonight on Court 1, in the club's own date, so the agenda has a game and open time around it.
sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
  select '${PEOPLE.ben.id}', id, (now() at time zone 'Pacific/Auckland')::date, '21:00', '22:00', 60, 'confirmed', 80, 'card', 'agenda-test', 'pi_agenda' from courts where venue_slug = '${CLUB}' and name = 'Court 1' limit 1`)
const b = await chromium.launch()
try {
  const o = await open(b, 'owner', { viewport: { width: 1280, height: 900 } }); const p = o.page
  await visit(p, `/admin/today?venue=${CLUB}`)
  await p.locator('[data-testid=court-tile]', { has: p.locator('[aria-label="Court 1"]') }).first().click()
  const br = p.locator('[data-testid=court-briefing]')
  await br.waitFor({ timeout: 8000 }).catch(() => {})
  ok('Computer: tapping a court opens its briefing', await br.count() === 1)
  ok('…with a ring for how full it is today', /\d+%/.test(await br.locator('[data-testid=court-pct]').textContent().catch(() => '')))
  ok('…and its numbers (games today, left to sell)', /game/.test(await br.locator('[data-testid=court-games]').innerText().catch(() => '')) && (await br.locator('[data-testid=court-left]').count()) === 1)
  const kinds = await br.locator('[data-testid=court-item], [data-testid=court-gap]').evaluateAll(els => els.map(e => e.getAttribute('data-kind') ?? 'open'))
  const hasGame = await br.locator('[data-testid=court-item][data-kind=game]', { hasText: /Ben/ }).count()
  const late = Number(sql(`select extract(hour from (now() at time zone 'Pacific/Auckland'))`))
  if (late < 22) ok('…the rest of the day as a list: tonight’s game shows as a card', hasGame === 1, kinds.join(',')) // after 10pm the 9pm game is over
  if (late < 20) ok('…and open time shows as its own row', kinds.includes('open'), kinds.join(','))
  ok('…Block the court and Day board are there', await br.locator('[data-testid=court-block]:visible').count() === 1 && await br.locator('[data-testid=court-board]:visible').count() === 1)
  await o.ctx.close()

  const m = await open(b, 'owner', { viewport: { width: 375, height: 667 } }); const q = m.page
  await visit(q, `/admin/today?venue=${CLUB}`)
  await q.locator('[data-testid=court-tile]', { has: q.locator('[aria-label="Court 1"]') }).first().click()
  const sh = q.locator('[data-testid=court-briefing-m]')
  await sh.waitFor({ timeout: 8000 }).catch(() => {})
  ok('iPhone SE: the briefing opens as a sheet with the ring', await sh.isVisible().catch(() => false) && await sh.locator('[data-testid=court-pct-m]').isVisible().catch(() => false))
  const wide = await sh.evaluate(el => [...el.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > window.innerWidth + 1).length)
  ok('…nothing runs off the side of the screen', wide === 0, String(wide))
  ok('…with Block the court and Day board at the bottom', await sh.locator('[data-testid=court-block-m]:visible').count() === 1 && await sh.locator('[data-testid=court-board-m]:visible').count() === 1)
  await m.ctx.close()
} catch (e) { ok('Court briefing test ran without an error', false, String(e).slice(0, 300)) } finally {
  clean()
  await done(b)
}
