// The little bar at the top of a phone panel means "pull me down", so it does: a pull closes the panel, a small one
// springs back, pushing up does nothing, a long panel scrolls first, and the page behind stays where it was.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const CLUB = 'auckland-takapuna', phone = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
const clean = () => sql(`delete from bookings where notes = 'pull-down'`)
clean()
const drag = async (p, x, from, by, hold = 60) => {
  const c = await p.context().newCDPSession(p), at = v => [{ x, y: v, id: 1 }]
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) })
  for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + by * i / 10) }); await p.waitForTimeout(16) }
  if (hold) await p.waitForTimeout(hold)
  if (process.env.SHOT && hold > 500) console.log(`PIC|pull.png|${(await p.screenshot()).toString('base64')}`)
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(450); await c.detach()
}
// A flick: 75px in 48 thousandths of a second, each touch stamped with its own time as a phone's screen does, so a busy
// test machine can't turn it into a slow drag. (slow = the same short pull, but unhurried: that one springs back.)
const flick = async (p, x, from, gap = 16) => {
  const c = await p.context().newCDPSession(p), t0 = Date.now() / 1000 - gap * 4 / 1000, send = (type, i, y) => c.send('Input.dispatchTouchEvent', { type, timestamp: t0 + i * gap / 1000, touchPoints: y === null ? [] : [{ x, y, id: 1 }] })
  await send('touchStart', 0, from); for (let i = 1; i <= 3; i++) await send('touchMove', i, from + 25 * i); await send('touchEnd', 3.5, null)
  await p.waitForTimeout(450); await c.detach()
}
// Every panel that slides up from the bottom of a phone has the bar, so a new one can't be added without it.
{
  const files = readdirSync('components', { recursive: true }).filter(f => f.endsWith('.tsx')), bare = []
  for (const f of files) {
    const t = readFileSync('components/' + f, 'utf8'), frames = (t.match(/fixed inset-0[^"`]*\bitems-end\b/g) ?? []).length, bars = (t.match(/<PullBar\b/g) ?? []).length
    // "Is this right?" floats in the middle and needs an answer.
    if (frames > bars && !f.endsWith('home/WhoWon.tsx')) bare.push(`${f}: ${frames} panels, ${bars} bars`)
  }
  ok('Every panel that slides up has the bar', bare.length === 0, bare.join(' | '))
}
const b = await chromium.launch()
// Opens it, tries a push up and a small pull (both leave it open and in place), then a real pull (it closes).
async function pulls(p, name, openIt, panel) {
  const bar = p.locator('[data-testid=pull-bar]:visible'), is = () => p.locator(panel).first().isVisible()
  await openIt(); await bar.waitFor({ timeout: 8000 }); await p.waitForTimeout(300)
  const top = async () => Math.round((await bar.boundingBox()).y), was = await top(), y = await p.evaluate(() => Math.round(scrollY))
  await drag(p, 187, was + 30, 45, 200); ok(`${name}: a small pull springs back`, await is() && await top() === was, `${was} -> ${await top().catch(() => 'gone')}`)
  if (was > 120) { await drag(p, 187, was + 60, -80); ok(`${name}: pushing up leaves it where it is`, await is() && await top() === was) }
  await drag(p, 187, was + 4, 220, process.env.SHOT && name.startsWith('Court') ? 700 : 60)
  ok(`${name}: pulling it down closes it`, await bar.count() === 0)
  ok(`${name}: the page behind didn\u2019t move`, await p.evaluate(() => Math.round(scrollY)) === y)
  await openIt(); await bar.waitFor({ timeout: 8000 }); await p.waitForTimeout(300)
  ok(`${name}: it opens again in place`, await top() === was, `${was} -> ${await top()}`)
  await flick(p, 187, was + 4, 120); ok(`${name}: the same short pull, unhurried, springs back`, await is() && await top() === was)
  if (process.env.SHOT) console.log(`PIC|${name.replace(/\W+/g, '-')}.png|${(await p.screenshot()).toString('base64')}`)
  await flick(p, 187, was + 4); await p.waitForTimeout(100)
  ok(`${name}: a quick flick closes it too`, await bar.count() === 0)
}
try {
  await Promise.all([
    (async () => {
      const { page: p } = await open(b, 'owner', phone); await visit(p, `/admin/today?venue=${CLUB}`)
      const court = () => p.locator('[data-testid=court-tile]', { has: p.locator('[aria-label="Court 1"]') }).first().click()
      await pulls(p, 'Court panel', court, '[data-testid=court-briefing-m]')
      // A panel longer than the screen scrolls, and only pulls from its top.
      await court(); await p.locator('[data-testid=pull-bar]:visible').waitFor(); await p.waitForTimeout(300)
      await p.evaluate(() => { const s = document.querySelector('[data-testid=pull-bar]').parentElement, d = document.createElement('div'); d.style.height = '900px'; s.append(d); s.scrollTop = 300 })
      await drag(p, 187, 300, 150); const left = await p.evaluate(() => document.querySelector('[data-testid=pull-bar]')?.parentElement.scrollTop)
      ok('A long panel scrolls back up instead of closing', left !== undefined && left < 300, String(left))
      await p.locator('[data-testid=court-briefing-m] [aria-label=Close]').click()
      ok('The X still closes it', await p.locator('[data-testid=pull-bar]:visible').count() === 0)
      await pulls(p, 'View the app as', async () => {
        const sw = p.locator('[data-testid=view-switch] button:visible').first()
        if (!await sw.count()) { await p.locator('[data-testid=me-button]:visible').first().click(); await sw.waitFor({ timeout: 8000 }); await p.waitForTimeout(300) }
        await sw.click()
      }, '[aria-label="View the app as"]')
    })(),
    (async () => {
      const { page: p } = await open(b, 'owner', phone); await visit(p, `/players?venue=${CLUB}`)
      await pulls(p, 'Switch club', () => p.locator('[data-testid=club-picker]').first().evaluate(e => (e.matches('button') ? e : e.querySelector('button')).click()), '[data-testid=club-picker-panel]')
    })(),
    (async () => {
      const g = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes)
        select '${PEOPLE.ben.id}', id, (now() at time zone 'Pacific/Auckland')::date + 9, '09:00', '10:00', 60, 'confirmed', 40, 'card', 'pi_pull', 'pull-down' from courts where venue_slug = '${CLUB}' and name = 'Court 2' limit 1 returning id`))
      sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${g}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}', 10, 'paid')`)
      sql(`insert into game_chat_messages (booking_id, user_id, body) values ('${g}', '${PEOPLE.ben.id}', 'Pull me')`)
      const { page: p } = await open(b, 'ben', phone); await visit(p, `/chat/${g}`)
      await pulls(p, 'Delete this message', async () => { await p.locator('[data-testid=chat-mine-bubble]', { hasText: 'Pull me' }).click(); await p.locator('[data-testid=chat-menu-delete]').click() }, '[data-testid=chat-delete-sheet]')
      ok('Pulling it away deletes nothing', sql(`select count(*) from game_chat_messages where booking_id = '${g}' and body = 'Pull me'`) === '1')
    })(),
    (async () => { // The app's one shared pop-up, and words being typed in it
      const { page: p } = await open(b, 'alice', phone); await visit(p, `/players/${PEOPLE.alice.id}`)
      const nick = () => p.locator('[data-testid=edit-nickname]').first().evaluate(e => (e.matches('button') ? e : e.querySelector('button') ?? e).click()), sheet = '[data-testid=nickname-sheet]', box = p.locator('[data-testid=nickname-input]')
      const top = async () => Math.round((await p.locator('[data-testid=pull-bar]:visible').boundingBox()).y)
      await pulls(p, 'The shared pop-up (Nickname)', nick, sheet)
      await nick(); await p.waitForTimeout(400); await box.fill('Ace'); const was = await top()
      await drag(p, 187, was + 4, 260); ok('Typed something: a pull springs back and keeps the words', await p.locator(sheet).isVisible() && await box.inputValue() === 'Ace' && await top() === was)
      await box.fill(''); await drag(p, 187, was + 4, 260); ok('Nothing typed any more: it closes', await p.locator(sheet).count() === 0)
      await nick(); await p.waitForTimeout(400); await box.fill('Ace'); await p.locator(`${sheet} [aria-label=Close]`).click(); ok('The X still closes it with words in it', await p.locator(sheet).count() === 0)
    })(),
    (async () => {
      const { page: p } = await open(b, 'owner', phone); await visit(p, `/admin/setup?venue=${CLUB}`)
      await pulls(p, 'Club settings drawer', () => p.locator('[data-testid^=setting-][aria-haspopup=dialog]').nth(3).evaluate(e => e.click()), '[data-testid=settings-drawer]')
      ok('…still on Club settings', p.url().includes('/admin/setup'))
      await visit(p, `/players?venue=${CLUB}`)
      await pulls(p, 'Message your players', () => p.locator('[data-testid=announce-open-phone]').click(), '[aria-label="Message your players"]')
      const row = () => p.locator('[data-testid=player-row]:visible').first().click()
      await pulls(p, 'A player', row, '[data-testid=player-sheet]')
      await row(); await p.locator('[data-testid=panel-message]:visible').click(); const m = p.locator('[data-testid=message-sheet]'); await m.waitFor(); await p.waitForTimeout(300)
      const bar = m.locator('[data-testid=pull-bar]'), y = Math.round((await bar.boundingBox()).y)
      await drag(p, 187, y + 4, 260); ok('Message one player: pulls away', await m.count() === 0)
    })(),
    (async () => {
      const { page: p } = await open(b, 'owner', phone)
      await visit(p, `/admin/today?venue=${CLUB}`)
      await p.locator('[data-testid=court-tile]', { has: p.locator('[aria-label="Court 2"]') }).first().click(); await p.waitForTimeout(400)
      const offer = p.locator('[data-testid^=court-offer]:visible').first(), sheet = p.locator('[aria-label="Fill empty courts"]')
      if (await offer.count()) { // Late in the evening there is nothing left to offer.
        await offer.click(); await sheet.waitFor(); await p.waitForTimeout(300)
        const y = Math.round((await sheet.locator('[data-testid=pull-bar]').boundingBox()).y)
        await drag(p, 187, y + 4, 260); ok('Fill empty courts: pulls away, the court panel stays', await sheet.count() === 0 && await p.locator('[data-testid=court-briefing-m]').isVisible())
      }
      const wide = await open(b, 'owner', { viewport: { width: 1280, height: 800 } }); await visit(wide.page, `/players/${PEOPLE.alice.id}`)
      await visit(wide.page, `/admin/setup?venue=${CLUB}`); await wide.page.locator('[data-testid^=setting-][aria-haspopup=dialog]').nth(3).click(); await wide.page.waitForTimeout(400)
      ok('On a computer: no bar', await wide.page.locator('[data-testid=settings-drawer]').isVisible() && await wide.page.locator('[data-testid=pull-bar]:visible').count() === 0)
    })(),
  ])
} finally { clean() }
await done(b)
