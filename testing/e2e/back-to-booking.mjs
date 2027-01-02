// Back from a game's chat returns to the booking you were in: open, and where it was on the screen. On a phone and a
// computer, for a game you booked and one you joined, with our own Back and the phone's own.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-v', 'ON_ERROR_STOP=1', '-At', '-q', '-c', q]).toString().trim()
const N = 'back-to-booking', R = 'set session_replication_role = replica;'
const courts = sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name limit 4`).split('\n')
const clean = () => sql(`${R} delete from booking_splits where booking_id in (select id from bookings where notes = '${N}'); delete from bookings where notes = '${N}'`)
clean()
const game = (i, day, who = 'alice') => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
  values ('${PEOPLE[who].id}', '${courts[i % courts.length]}', (now() at time zone 'Pacific/Auckland')::date + ${day}, '14:00', '15:00', 60, 'confirmed', 64, 'card', '${N}', 'pi_${N}_${day}') returning id`)
const mine = [8, 9, 10, 11, 12].map(d => game(d, d)), joined = game(1, 13, 'cara'), over = game(2, -2)
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${joined}', '${PEOPLE.cara.id}', '${PEOPLE.alice.id}', 16, 'paid')`)
const b = await chromium.launch()
try {
  for (const [name, view] of [['phone', { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }], ['computer', { viewport: { width: 1280, height: 860 } }]]) {
    const { page: p, errors } = await open(b, 'alice', view)
    const box = id => p.locator(`#booking-${id}`), isOpen = id => box(id).locator('[data-testid=booking-open], [data-testid=joined-close]').first()
    const top = id => box(id).evaluate(e => Math.round(e.getBoundingClientRect().top))
    const count = () => p.locator('[data-testid=booking-open], [data-testid=joined-close]').count()
    const back = async how => { if (how === 'own') await p.goBack(); else await p.locator('[data-testid=top-back]:visible, [data-testid=page-back]:visible').first().click() }
    // Opened by a tap, then its Chat, then Back.
    const there = async (id, how) => {
      await box(id).locator('button').first().click(); await isOpen(id).waitFor()
      const chat = box(id).locator('a[href^="/chat/"]').first(); await chat.scrollIntoViewIfNeeded(); await p.waitForTimeout(300)
      await p.evaluate(x => { const c = document.getElementById(`booking-${x}`); addEventListener('click', () => { window.__was = Math.round(c.getBoundingClientRect().top) }, { capture: true, once: true }) }, id)
      await chat.click(); await p.waitForURL(/\/chat\//); const was = await p.evaluate(() => window.__was); await p.locator('[data-testid=chat-head]').first().waitFor()
      await back(how); await p.waitForURL(/\/mybookings/); const open = await isOpen(id).waitFor({ timeout: 6000 }).then(() => true, () => false); await p.waitForTimeout(900)
      return { open, was, now: await top(id), count: await count() }
    }
    await visit(p, '/home'); await visit(p, '/mybookings'); await box(mine[0]).waitFor()
    for (const [id, how, what] of [[mine[3], 'ours', 'a game you booked, our Back'], [mine[4], 'own', 'a game you booked, the phone\'s own Back'], [joined, 'ours', 'a game you joined']]) {
      const r = await there(id, how)
      ok(`${name}: ${what}: the same booking is open, and only that one`, r.open && r.count === 1, JSON.stringify(r))
      ok(`${name}: ${what}: it is where it was on the screen`, Math.abs(r.now - r.was) <= 3, JSON.stringify(r))
      if (id === joined) { await p.locator('[data-testid=joined-close]').click() } else {
        await p.goBack(); await p.waitForTimeout(400)
        ok(`${name}: ${what}: one more Back closes it and stays on My bookings`, await count() === 0 && /\/mybookings/.test(p.url()), p.url())
      }
    }
    // From its chat twice over, then closed by its arrow and refreshed: nothing opens by itself.
    await there(mine[2], 'ours'); await box(mine[2]).locator('a[href^="/chat/"]').first().click(); await p.waitForURL(/\/chat\//); await p.locator('[data-testid=chat-head]').first().waitFor(); await back('ours'); await p.waitForURL(/\/mybookings/)
    ok(`${name}: in and out of the chat twice, still open`, await isOpen(mine[2]).waitFor({ timeout: 6000 }).then(() => true, () => false))
    await p.locator('[data-testid=booking-close]').click().catch(() => {}); await p.waitForTimeout(500); const closed = await count(); await p.reload(); await box(mine[0]).waitFor(); await p.waitForTimeout(700)
    ok(`${name}: closed stays closed, after a refresh too`, closed === 0 && await count() === 0, `${closed}`)
    // A link to one game, then another game's chat: Back is the one you were in, not the one the link was for.
    await visit(p, `/mybookings?open=${mine[0]}`); await isOpen(mine[0]).waitFor(); await p.waitForTimeout(700); await p.locator('[data-testid=booking-close]').click(); await p.waitForTimeout(500)
    const other = await there(mine[1], 'ours')
    ok(`${name}: came by a link to another game: Back is still the one you were in`, other.open && other.count === 1 && Math.abs(other.now - other.was) <= 3, JSON.stringify(other))
    ok(`${name}: no errors`, errors.length === 0, errors.join(' | '))
    // The chat opened straight from an alert: nothing to go back to, so Back is its booking.
    const { page: q } = await open(b, 'alice', view)
    const goBack = () => q.locator('[data-testid=top-back]:visible, [data-testid=page-back]:visible').first().click()
    await q.goto(`http://localhost:3000/chat/${mine[1]}`); await q.locator('[data-testid=chat-head]').first().waitFor(); await q.waitForTimeout(500); await goBack(); await q.waitForURL(/\/mybookings/)
    ok(`${name}: chat opened from an alert: Back opens its booking`, await q.locator(`#booking-${mine[1]} [data-testid=booking-open]`).waitFor({ timeout: 8000 }).then(() => true, () => false))
    const { page: o } = await open(b, 'alice', view)
    await o.goto(`http://localhost:3000/chat/${over}`); await o.locator('[data-testid=chat-head]').first().waitFor(); await o.waitForTimeout(500); await o.locator('[data-testid=top-back]:visible, [data-testid=page-back]:visible').first().click(); await o.waitForURL(/\/mybookings/); await o.locator('[data-testid=mine-tabs]').waitFor(); await o.waitForTimeout(900)
    ok(`${name}: the chat of a game that's over: Back is the list, with nothing odd said`, !/isn.t in your upcoming|no longer on/i.test(await o.locator('body').innerText()))
  }
} finally { clean() }
await done(b)
