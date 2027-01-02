// Change booking, Invite a friend and the manager's booking details come up once, complete: nothing small first that then
// grows, even when the connection is slow. And a game's
// chat always shows four places, so a game with nobody else in it yet doesn't look broken.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim().split('\n').filter(x => x !== 'SET')[0]
const A = PEOPLE.alice.id
const game = day => sql(`set session_replication_role = replica; insert into public.bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method, notes)
  select '${A}', c.id, (now() at time zone 'Pacific/Auckland')::date + ${day}, '10:00', '11:00', 60, 40, 'confirmed', 'card', 'change-once'
  from public.courts c where c.venue_slug = 'auckland-takapuna' order by c.name limit 1 returning id`)
const clear = () => sql(`set session_replication_role = replica; delete from public.bookings where notes = 'change-once'`)
const b = await chromium.launch()
try {
  clear(); const soon = game(5), played = game(-1)
  for (const [at, opts] of [['phone', { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }], ['computer', { viewport: { width: 1440, height: 900 } }]]) {
    const p = (r => r.page ?? r)(await open(b, 'alice', { ...opts, colorScheme: 'dark' }))
    const pic = async (name, pg = p) => { if (process.env.SHOT) console.log(`PIC|${at}-${name}.png|${(await pg.screenshot()).toString('base64')}`) }
    for (const slow of [0, 1500]) {
      const say = `${at}${slow ? ', slow connection' : ''}`
      await p.unroute('**/api/reschedule-booking?*').catch(() => {})
      if (slow) await p.route('**/api/reschedule-booking?*', async r => { await new Promise(s => setTimeout(s, slow)); await r.continue().catch(() => {}) })
      await visit(p, `/mybookings?open=${soon}`)
      const btn = p.locator('[data-testid=booking-reschedule]:visible').first(); await btn.waitFor()
      if (!slow) await p.waitForTimeout(1500)
      await p.evaluate(() => { window.__seen = []; const f = () => { const d = document.querySelector('[data-testid=change-booking]'); if (d) window.__seen.push([d.offsetHeight, /Finding free/.test(d.textContent)]); window.__raf = requestAnimationFrame(f) }; f() })
      await btn.click()
      if (slow) ok(`${say}: the button says it's opening`, /opening/.test(await btn.innerText()))
      await p.locator('[data-testid=change-row]').first().waitFor(); await p.waitForTimeout(900)
      const seen = await p.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__seen })
      const sizes = [...new Set(seen.map(x => x[0]))]
      ok(`${say}: it comes up once, at its full size`, sizes.length === 1 && !seen.some(x => x[1]), sizes.join(', '))
      if (!slow) await pic('change')
      await p.locator('[data-testid=change-booking]').getByRole('button', { name: 'Cancel', exact: true }).click(); await p.locator('[data-testid=change-booking]').waitFor({ state: 'detached' })
      ok(`${say}: closed, the button reads as before`, !/opening/.test(await btn.innerText()))
      await btn.click(); await p.locator('[data-testid=change-row]').first().waitFor()
      ok(`${say}: it opens again`, true)
    }
    await p.unroute('**/api/reschedule-booking?*')
    for (const [id, what] of [[soon, 'coming up'], [played, 'already played']]) {
      await visit(p, `/chat/${id}`)
      const who = p.locator(at === 'phone' ? '[data-testid=chat-player]:visible' : '[data-testid=chat-party]:visible'); await who.first().waitFor()
      const t = (await who.allInnerTexts()).map(x => x.replace(/\s+/g, ' '))
      ok(`${at}: a game ${what} with nobody else in it shows four places`, t.length === 4 && /You/.test(t[0]) && [2, 3, 4].every(n => t[n - 1].includes(`Spot ${n}`) && /Empty/.test(t[n - 1])), t.join(' | '))
      await pic(`chat-${id === soon ? 'soon' : 'played'}`)
    }
    const grows = async (pg, api, tap, sheet, ready, name) => {
      await pg.route(api, async r => { await new Promise(x => setTimeout(x, 1200)); await r.continue().catch(() => {}) })
      await pg.evaluate(x => { window.__seen = []; const f = () => { const d = [...document.querySelectorAll(x)].pop(); if (d?.offsetHeight) window.__seen.push(d.offsetHeight); window.__raf = requestAnimationFrame(f) }; f() }, sheet)
      await tap.click(); await pg.locator(ready).locator('visible=true').first().waitFor(); await pg.waitForTimeout(700)
      const sizes = [...new Set(await pg.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__seen }))]
      ok(`${at}, slow connection: ${name} comes up once, at its full size`, sizes.length === 1, sizes.join(', ')); await pic(name.replace(/ /g, '-'), pg)
    }
    await visit(p, '/home'); await grows(p, '**/api/invites/seat', p.locator('[data-testid=invite-seat]:visible, [data-testid=invite-mate]:visible').first(), '[data-testid=invite-mate-sheet]', '[data-testid=invite-mate-share]', 'Invite a friend')
    await p.context().close()
    const o = await open(b, 'owner', { ...opts, colorScheme: 'dark' }); await o.ctx.addCookies([{ name: 'pc_view', value: 'admin', url: 'http://localhost:3000' }])
    await visit(o.page, '/admin?tab=bookings&venue=auckland-takapuna'); await grows(o.page, '**/api/admin/booking-roster?*', o.page.locator('[data-testid=booking-face]:visible, button[data-testid=booking-row]:visible').first(), '[role=dialog]', '[data-testid=roster-list]', 'The booking details')
    await o.ctx.close()
  }
} finally { clear() }
await done(b)
