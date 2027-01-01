// Back from a game's chat always leaves it, however you got there: a phone alert, the bell, a swipe, the chat's own
// notification tapped while you're in it, a reload.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const A = PEOPLE.alice.id, day = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + 2, 'YYYY-MM-DD')`), court = sql(`select id from courts where venue_slug='auckland-takapuna' order by name desc limit 1`)
const B = sql(`set session_replication_role=replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${A}','${court}','${day}','09:00','10:30',90,'confirmed',105,'card','pi_x','bk') returning id`).split('\n').pop()
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${B}','${A}','${PEOPLE.ben.id}',26.25,'pending')`)
const note = () => sql(`delete from notifications where user_id='${A}'; insert into notifications (user_id,type,message,read) values ('${A}','chat:${B}','Sun 2:00 pm · Court 1 · Ben: hi',false)`)
const b = await chromium.launch()
const chat = `/chat/${B}`
const run = async (name, want, f) => {
  note(); const o = await open(b, 'alice', { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }), p = await o.ctx.newPage() // a fresh tab: nothing before it, as when a phone alert opens the app
  try {
    await f(p); await p.waitForURL(u => u.pathname === chat, { timeout: 8000 }); await p.locator('[data-testid=game-chat]').waitFor({ timeout: 8000 }); await p.waitForTimeout(500)
    const info = await p.evaluate(() => [sessionStorage.getItem('pt_nav_depth'), history.length, !!history.state?.ptPanel]); const t = Date.now()
    await p.locator('[data-testid=top-back]').click({ timeout: 4000 }); await p.waitForTimeout(2500)
    const u = new URL(p.url()); ok(`${name}: Back goes to ${want}`, u.pathname === want, `${u.pathname} ${JSON.stringify(info)}`)
  } catch (e) { ok(name, false, String(e.message).split('\n')[0] + ' ' + p.url()) }
  await o.ctx.close()
}
const bell = async p => { await p.locator('button[aria-label^="Notifications"]:visible').first().click(); await p.locator('[data-testid=notif-row]').first().waitFor(); await p.waitForTimeout(300) }
const tapNote = p => p.locator('[data-testid=notif-row] [data-testid=notif-title]').first().click()
const jobs = [
  ['opened straight from a phone alert', '/mybookings', async p => { await p.goto(BASE + chat) }],
  ['Home, bell, tap the chat notification', '/home', async p => { await visit(p, '/home'); await bell(p); await tapNote(p) }],
  ['phone alert, then Bookings, then swipe back to the chat', '/mybookings', async p => { await p.goto(BASE + chat); await p.waitForTimeout(900); await p.locator('[data-testid=tab-bar] a[href="/mybookings"]').click(); await p.waitForURL(/mybookings/); await p.waitForTimeout(800); await p.evaluate(() => history.back()); await p.waitForTimeout(900) }],
  ['in the chat: bell, tap the same chat', '/mybookings', async p => { await p.goto(BASE + chat); await p.waitForTimeout(900); await bell(p); await tapNote(p); await p.waitForTimeout(900) }],
  ['Home then chat; in the chat: bell, tap the same chat', '/home', async p => { await visit(p, '/home'); await bell(p); await tapNote(p); await p.waitForURL(u => u.pathname === chat); await p.waitForTimeout(900); note(); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await bell(p); await tapNote(p); await p.waitForTimeout(900) }],
  ['in the chat: open the bell, close with the cross', '/mybookings', async p => { await p.goto(BASE + chat); await p.waitForTimeout(900); await bell(p); await p.locator('[data-testid=notif-panel] button[aria-label="Close"], button[aria-label^="Close"]:visible').first().click(); await p.waitForTimeout(700) }],
  ['Home then chat, then reload', '/home', async p => { await visit(p, '/home'); await bell(p); await tapNote(p); await p.waitForURL(u => u.pathname === chat); await p.waitForTimeout(800); await p.reload() }],
  ['Change the booking, then the chat', '/mybookings', async p => { await p.goto(`${BASE}/mybookings?open=${B}`); await p.waitForTimeout(1500); await p.locator(`a[href="${chat}"]:visible`).first().click() }],
]
await Promise.all([0, 1, 2].map(async k => { for (let i = k; i < jobs.length; i += 3) await run(...jobs[i]) }))
sql(`delete from bookings where id = '${B}'; delete from notifications where user_id='${A}'`)
await done(b)
