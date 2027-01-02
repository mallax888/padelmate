// Chats: every game's chat in one list. The button at the top of the side menu (computer) and the pill on My bookings (phone)
// count what's new; the list has the newest message first; reading one takes it off the count; nobody sees another's games.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const R = 'set session_replication_role = replica;', T = `(now() at time zone 'Pacific/Auckland')::date`, { alice, ben, cara, desk } = PEOPLE
const court = sql(`select id from courts where venue_slug = 'auckland-takapuna' and is_active order by name limit 1`)
// Only the games made here: everyone else's are put away, and put back at the end for the tests after this one.
sql(`${R} drop table if exists _put_away, _put_msgs, _put_state; create table _put_away as select id, status from bookings; create table _put_msgs as select * from game_chat_messages; create table _put_state as select * from game_chat_state; delete from game_chat_messages; delete from game_chat_state; update bookings set status = 'cancelled' where date >= ${T} - 9`)
const game = (who, days, at) => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${who.id}', '${court}', ${T} + ${days}, '${at}', time '${at}' + interval '1 hour', 60, 'confirmed', 60, 'card', 'chats-test') returning id`)
const share = (g, by, who) => sql(`${R} insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${g}', '${by.id}', '${who.id}', 15, 'paid')`)
const say = (g, who, body, ago) => sql(`${R} insert into game_chat_messages (booking_id, user_id, kind, body, created_at) values ('${g}', '${who.id}', 'text', '${body}', now() - interval '${ago}')`)
const both = game(alice, 3, '10:00'), quiet = game(alice, 2, '12:00'), hers = game(ben, 5, '18:00'), muted = game(alice, 4, '09:00'), open1 = game(cara, 6, '19:00'), notMine = game(ben, 2, '20:00'), alone = game(alice, 7, '08:00'), old = game(alice, -12, '08:00')
share(both, alice, ben); share(both, alice, cara); share(quiet, alice, ben); share(hers, ben, alice); share(muted, alice, cara); share(notMine, ben, cara); share(old, alice, ben)
const match = sql(`${R} insert into open_matches (booking_id, organizer_id, venue_slug, date, start_time, end_time) select '${open1}', '${cara.id}', 'auckland-takapuna', ${T} + 6, '19:00', '20:00' returning id`).split('\n')[0]
sql(`${R} insert into open_match_players (match_id, player_id, status) values ('${match}', '${alice.id}', 'accepted')`)
say(both, ben, 'Who has balls?', '10 minutes'); say(both, cara, 'I do', '5 minutes'); say(hers, ben, 'See you there', '2 hours'); say(muted, cara, 'Muted hello', '1 minute'); say(open1, cara, 'Welcome', '3 hours'); say(notMine, cara, 'Not for Alice', '1 minute'); say(old, ben, 'Long gone', '12 days')
sql(`${R} insert into game_chat_state (booking_id, user_id, muted) values ('${muted}', '${alice.id}', true)`)
const Q = t => `[data-testid=${t}]`, b = await chromium.launch(), shot = process.env.SHOT ? 2 : 1, dark = { colorScheme: 'dark', deviceScaleFactor: shot }
const PC = { viewport: { width: 1380, height: 900 }, ...dark }, SE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, ...dark }
const pic = async (p, n) => { if (process.env.SHOT) console.log(`PIC|${n}.png|${(await p.screenshot()).toString('base64')}`) }
const [pc, ph, other] = await Promise.all([open(b, 'alice', PC), open(b, 'alice', SE), open(b, 'ben', PC)]), p = pc.page, m = ph.page
// ── A computer
await visit(p, '/home'); await p.locator(Q('sidebar-chats-count')).waitFor()
ok('Computer: the Chats button counts what’s new, without the muted one', await p.locator(Q('sidebar-chats-count')).innerText() === '4', await p.locator(Q('sidebar-chats-count')).innerText())
await p.click(Q('sidebar-chats')); await p.waitForURL('**/chat'); await p.locator(Q('chat-row')).first().waitFor()
const ids = await p.locator(Q('chat-row')).evaluateAll(e => e.map(x => x.dataset.id))
ok('The list: newest message first, then the game nobody has written in', ids.join() === [muted, both, hers, open1, quiet].join(), ids.map(i => ({ [muted]: 'muted', [both]: 'both', [hers]: 'hers', [open1]: 'open', [quiet]: 'quiet', [alone]: 'ALONE', [old]: 'OLD', [notMine]: 'NOT MINE' })[i] ?? i).join(', '))
const row = (pg, id) => pg.locator(`${Q('chat-row')}[data-id="${id}"]`)
ok('…who’s in it, the last thing said, when the game is, and how many are new', /Ben and Cara\s+Cara: I do\s+\w{3} \d+ \w{3}, 10:00 am\s+5 min\s+2$/.test(await row(p, both).innerText()), (await row(p, both).innerText()).replace(/\n/g, ' | '))
ok('…a muted chat says so and has no count', /Muted$/.test((await row(p, muted).innerText()).trim()) && await row(p, muted).locator(Q('chat-new')).count() === 0)
ok('…and a game with nothing said yet says that', /No messages yet/.test(await row(p, quiet).innerText()))
ok('No Back on a computer: Chats is in the menu, and its button is the one lit', await p.locator('aside [aria-current=page], nav [aria-current=page]').evaluateAll(e => e.filter(x => x.offsetParent).length) === 1 && await p.locator(`${Q('page-back')}:visible`).count() === 0 && await p.locator(`${Q('sidebar-chats')}[aria-current=page]`).count() === 1)
ok('…with an icon you can see', await p.locator(Q('sidebar-chats')).evaluate(e => { const s = getComputedStyle(e); return s.color !== 'rgb(255, 255, 255)' && s.color !== s.backgroundColor }))
await pic(p, 'chats-real-pc')
await row(p, both).click(); await p.waitForURL(`**/chat/${both}`); await p.waitForTimeout(1500)
ok('Opening a chat takes its messages off the count', await p.locator(Q('sidebar-chats-count')).innerText() === '2', await p.locator(Q('sidebar-chats-count')).innerText())
// ── Somebody else
await visit(other.page, '/chat'); const his = await other.page.locator(Q('chat-row')).evaluateAll(e => e.map(x => x.dataset.id))
ok('Another player gets their own games only', his.includes(notMine) && !his.includes(muted) && !his.includes(open1), `${his.length} chats`)
// ── A phone
await visit(m, '/mybookings'); await m.locator(Q('chats-pill-count')).waitFor()
const tabs = await m.locator(Q('mine-tabs')).evaluate(e => { const k = [...e.children].map(x => x.getBoundingClientRect()); return { right: Math.max(...k.map(r => r.right)), edge: e.getBoundingClientRect().right, tops: new Set(k.map(r => Math.round(r.top))).size, wide: document.documentElement.scrollWidth } })
ok('Phone: a Chats pill beside the tabs on My bookings, all on one line', tabs.tops === 1 && tabs.right <= tabs.edge + 1 && tabs.wide <= 375 && await m.locator(Q('chats-pill-count')).innerText() === '2', JSON.stringify(tabs))
ok('…and a game’s new-message badge is clear of its arrow', await m.evaluate(() => [...document.querySelectorAll('[data-testid=booking-chat-unread]')].every(x => { const a = x.getBoundingClientRect(), b = x.closest('button')?.querySelector('[data-testid=booking-open-arrow]')?.getBoundingClientRect(); return !b || a.right <= b.left })) && await m.locator(Q('booking-chat-unread')).count() > 0)
await pic(m, 'chats-real-pill')
await m.tap(Q('chats-pill')); await m.waitForURL('**/chat'); await m.locator(Q('chat-row')).first().waitFor(); await m.waitForTimeout(400)
ok('…it opens the list, with one Back, and Bookings is the lit tab', await m.locator(`${Q('top-back')}:visible`).count() === 1 && await m.locator('nav a[href="/mybookings"][aria-current=page]').count() >= 1 && await m.evaluate(() => document.documentElement.scrollWidth <= 375))
await pic(m, 'chats-real-phone')
await m.tap(Q('top-back')); await m.waitForURL('**/mybookings'); ok('…and Back goes to My bookings', true)
await m.setViewportSize({ width: 320, height: 568 }); await m.waitForTimeout(300)
ok('…it still fits on the smallest phone', await m.evaluate(() => document.documentElement.scrollWidth <= 320) && await m.locator(Q('mine-tabs')).evaluate(e => [...e.children].every(x => x.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1)))
// ── Nobody to chat to
sql(`${R} update bookings set status = 'cancelled' where notes = 'chats-test'`); await visit(m, '/chat')
ok('With no shared games it says so, and how to get one', /No chats yet/.test(await m.locator(Q('chats-empty')).innerText()) && await m.locator(`${Q('chats-empty')} a[href="/book"]`).count() === 1)
// ── Someone running a club
const staff = await open(b, 'desk', PC); await staff.ctx.addCookies([{ name: 'pc_view', value: 'manager', url: 'http://localhost:3000' }]); await visit(staff.page, '/admin/today')
ok('The manager’s menu has no Chats button (it’s for players)', await staff.page.locator(Q('sidebar-chats')).count() === 0 && !!desk)
ok('No page errors', [pc, ph, other, staff].every(s => s.errors.length === 0), [pc, ph, other, staff].flatMap(s => s.errors).join(' | '))
const mine = `(select id from bookings where notes = 'chats-test')`
sql(`${R} delete from open_match_players where match_id in (select id from open_matches where booking_id in ${mine}); delete from open_matches where booking_id in ${mine}; delete from booking_splits where booking_id in ${mine}; delete from game_chat_messages; delete from game_chat_state; delete from bookings where notes = 'chats-test';
  update bookings b set status = p.status from _put_away p where p.id = b.id and b.status <> p.status; insert into game_chat_messages select * from _put_msgs; insert into game_chat_state select * from _put_state; drop table _put_away, _put_msgs, _put_state`)
await done(b)
