// The invite and the notifications list: the link shows the ticket, the message is tidy, and each notification has a
// heading, a line of detail and the right group, on a small phone and a computer.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const uuid = s => s.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l)), day = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + 10, 'YYYY-MM-DD')`)
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' order by name limit 1`), T = 'invitelook_' + 'a'.repeat(13)
sql(`delete from bookings where notes = 'invite-look'; delete from notifications where user_id = '${PEOPLE.alice.id}'`)
const G = uuid(sql(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${PEOPLE.alice.id}', '${court}', '${day}', '14:00', '15:30', 90, 'confirmed', 105, 'card', 'pi_look', 'invite-look') returning id`))
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status, invite_token) values ('${G}', '${PEOPLE.alice.id}', null, 26.25, 'pending', '${T}')`)
const png = async path => { const r = await fetch(BASE + path), b = Buffer.from(await r.arrayBuffer()); return { s: r.status, png: b.subarray(1, 4).toString() === 'PNG', w: b.length > 24 ? b.readUInt32BE(16) : 0, h: b.length > 24 ? b.readUInt32BE(20) : 0, b } }
const j = await (await fetch(`${BASE}/join/${T}`)).text(), meta = (html, k) => (html.match(new RegExp(`(?:property|name)="${k}" content="([^"]*)"`)) ?? [])[1] ?? ''
ok('An invite link shows "You’re invited to play padel", not the advert', /invited to play padel/.test(meta(j, 'og:title')) && !/BOOK\. PLAY/.test(meta(j, 'og:title')), meta(j, 'og:title'))
ok('…with the ticket picture', new RegExp(`/join/${T}/card`).test(meta(j, 'og:image')) && !/og-padeltech/.test(meta(j, 'og:image')), meta(j, 'og:image'))
const a = await png(`/join/${T}/card`), g = await png(`/g/${G}/card`)
ok('…which is a real 1200 × 630 picture, the same for a game link', a.s === 200 && a.png && a.w === 1200 && a.h === 630 && a.b.equals(g.b), JSON.stringify([a.s, a.w, a.h, g.s, a.b.length]))
ok('…that phones check again after five minutes, as a game can move', (await fetch(`${BASE}/g/${G}/card`)).headers.get('cache-control') === 'public, max-age=300')
const title = ((await (await fetch(`${BASE}/g/${G}`)).text()).match(/<title>([^<]*)/) ?? [])[1] ?? ''; ok('The game link has a tidy page name', /^Padel, \w{3}, .+ \| PadelTech$/.test(title) && title.split('PadelTech').length === 2, title)
if (process.env.PICS) console.log(`PIC|ticket.png|${a.b.toString('base64')}`)
ok('A link nobody was sent has no picture', (await png('/join/' + 'z'.repeat(24) + '/card')).s === 404)
sql(`update bookings set status = 'cancelled' where id = '${G}'`); ok('A cancelled game has none either', (await png(`/join/${T}/card`)).s === 404); sql(`update bookings set status = 'confirmed' where id = '${G}'`)

const rows = [['rain_alert:/rain/x', 'Rain likely for your game tomorrow: 80% chance at 6 pm on Court 1. Tap to see what you can do.', false, '4 minutes'], ['split_request:/mybookings', 'Ben Carter booked Court 1 on Mon, 11 Jan at 2:00 pm with you. Your share is $26.25.', false, '35 minutes'],
  ['split_paid:/mybookings', 'Cara paid their share of $26.25 for Mon, 11 Jan at 2:00 pm.', false, '1 hour'], ['chat:x', 'Mon 11 Jan 2:00 pm · Court 1 · Ben: Anyone got a spare racket?', true, '3 hours'], ['refund:/mybookings', 'Your game moved to a cheaper time, so $6.57 is going back to your card.', true, '5 hours'],
  ['booking_rescheduled:/mybookings', 'The club moved your game: Court 3, Tue, 12 Jan at 6:00 pm (was Court 1, 5:00 pm).', true, '1 day'], ['tournament_joined:/tournaments', "You're in Summer Americano at Pacific Padel Takapuna, Sat, 16 Jan at 9:00 am. See you on court!", true, '2 days']]
const fill = () => sql(`delete from notifications where user_id = '${PEOPLE.alice.id}'; insert into notifications (user_id, type, message, read, created_at) values ${rows.map(([t, m, r, ago]) => `('${PEOPLE.alice.id}', '${t}', '${m.replace(/'/g, "''")}', ${r}, now() - interval '${ago}')`).join(', ')}`)
const b = await chromium.launch()
for (const [name, viewport, extra, scheme] of [['phone', { width: 375, height: 667 }, { isMobile: true, hasTouch: true }, 'dark'], ['phone-light', { width: 375, height: 667 }, { isMobile: true, hasTouch: true }, 'light'], ['computer', { width: 1440, height: 900 }, {}, 'dark']]) {
  fill()
  const o = await open(b, 'alice', { viewport, ...extra, colorScheme: scheme, deviceScaleFactor: process.env.PICS ? 2 : 1 }), p = o.page
  await p.addInitScript(t => { try { localStorage.setItem('theme', t) } catch {} }, scheme)
  await visit(p, '/home'); await p.locator('button[aria-label^="Notifications"]:visible').first().click(); await p.locator('[data-testid=notif-row]').nth(6).waitFor()
  const t = await p.locator('[data-testid=notif-title]').allInnerTexts(), d = await p.locator('[data-testid=notif-detail]').allInnerTexts()
  ok(`${name}: every one has a short heading and its detail`, t.join('|') === 'Rain likely for your game tomorrow|$26.25 to pay|Cara paid $26.25|Ben in the game chat|$6.57 back to your card|The club moved your game|You’re in Summer Americano' && d.every(x => x.length > 5), t.join('|'))
  const fits = await p.evaluate(() => { const P = document.querySelector('[data-testid=notif-panel]').getBoundingClientRect(); return { in: P.left >= 0 && P.right <= innerWidth && P.bottom <= innerHeight, rows: [...document.querySelectorAll('[data-testid=notif-row]')].every(r => r.scrollWidth <= r.clientWidth + 1 && [...r.querySelectorAll('svg')].length >= 2), tap: [...document.querySelectorAll('[data-testid=notif-delete]')].every(x => x.getBoundingClientRect().width >= 30) } })
  ok(`${name}: it fits the screen, with a drawn icon on each`, fits.in && fits.rows && fits.tap, JSON.stringify(fits))
  if (process.env.PICS) { await p.waitForTimeout(400); console.log(`PIC|bell-${name}.png|${(await p.screenshot(name === 'computer' ? { clip: { x: 0, y: 0, width: 760, height: 760 } } : {})).toString('base64')}`) }
  await p.locator('[data-testid=notif-filter-money]').click()
  ok(`${name}: Money has the share, the payment and the refund`, (await p.locator('[data-testid=notif-title]').allInnerTexts()).join('|') === '$26.25 to pay|Cara paid $26.25|$6.57 back to your card')
  await p.locator('[data-testid=notif-filter-games]').click(); ok(`${name}: Games has the other four`, await p.locator('[data-testid=notif-row]').count() === 4)
  await p.locator('[data-testid=notif-delete]').first().click(); await p.waitForFunction(() => document.querySelectorAll('[data-testid=notif-row]').length === 3, null, { timeout: 5000 }).catch(() => {})
  ok(`${name}: the × takes one away and stays on the list`, await p.locator('[data-testid=notif-row]').count() === 3 && sql(`select count(*) from notifications where user_id = '${PEOPLE.alice.id}'`) === '6')
  ok(`${name}: no page errors`, o.errors.length === 0, o.errors.join(' | '))
  await o.page.context().close()
}
sql(`delete from bookings where notes = 'invite-look'; delete from notifications where user_id = '${PEOPLE.alice.id}'`)
await done(b)
