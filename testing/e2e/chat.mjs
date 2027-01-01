// Game chat: messages, seen by, bell and alert limits, pay your share, find a 4th on Open play, asking before joining,
// report and mute, "Same time next week?", closed chats, and the message box on a phone.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const CLUB = 'auckland-takapuna'
const NOTE = 'chat-test'
const TEST = `(select id from bookings where notes = '${NOTE}')`
const clean = () => sql(`delete from open_match_players where match_id in (select id from open_matches where booking_id in ${TEST});
  delete from open_matches where booking_id in ${TEST};
  delete from game_chat_votes where message_id in (select id from game_chat_messages where booking_id in ${TEST});
  delete from game_chat_reports where message_id in (select id from game_chat_messages where booking_id in ${TEST});
  delete from game_chat_state where booking_id in ${TEST};
  delete from booking_splits where booking_id in ${TEST};
  delete from bookings where notes = '${NOTE}';
  delete from notifications where type like 'chat:%' or type = 'chat_report'`)
clean()
const insert = q => sql(`set session_replication_role = replica; ${q}`).split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const court = n => sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1 offset ${n}`)
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
// Alice booked; Ben has paid his share, Cara still owes hers.
const game = (d, hour, c, caraPaid = false) => {
  const id = insert(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.alice.id}', '${court(c)}', '${d}', make_time(${hour}, 0, 0), make_time(${hour + 1}, 30, 0), 90, 'confirmed', 80, 'card', '${NOTE}') returning id`)
  sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${PEOPLE.alice.id}', '${PEOPLE.ben.id}', 20, 'paid')`)
  sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${id}', '${PEOPLE.alice.id}', '${PEOPLE.cara.id}', 20, '${caraPaid ? 'paid' : 'pending'}')`)
  return id
}
const soon = game(day(2), 18, 2)
const past = game(day(-1), 6, 3, true)
const old = game(day(-10), 6, 3, true)
const api = (page, url, method = 'GET', body) => page.evaluate(async ([u, m, b]) => { const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, d: await r.json().catch(() => ({})) } }, [url, method, body])

const b = await chromium.launch()
const a = await open(b, 'alice'); const ap = a.page
let r = await visit(ap, `/chat/${soon}`)
await ap.locator('[data-testid=game-chat]').waitFor({ timeout: 10000 }).catch(() => {})
ok('Chat opens for the booker', r.status === 200 && !r.broken && await ap.locator('[data-testid=game-chat]').count() === 1)
ok('…titled with the day, time and court', /^\w{3} \d{1,2} \w{3}, \d{1,2}:\d{2}\s?[ap]m/i.test(await ap.locator('[data-testid=chat-title]').innerText()) && await ap.locator('[data-testid=chat-head] [data-testid=ticket-court]').isVisible())
ok('…empty to start, with quick replies', await ap.locator('[data-testid=chat-empty]').count() === 1 && await ap.locator('[data-testid=chat-quick] button').count() === 3)
await ap.locator('[data-testid=chat-input]').fill("Who's bringing balls?")
await ap.locator('[data-testid=chat-input]').press('Enter')
await ap.locator('[data-testid=chat-mine]').first().waitFor({ timeout: 8000 }).catch(() => {})
ok('Enter sends, and it shows as yours', /bringing balls/.test(await ap.locator('[data-testid=chat-mine]').first().innerText().catch(() => '')))
ok('Ben and Cara each get one bell line for the game', sql(`select count(*) from notifications where type = 'chat:${soon}' and read = false`) === '2')
const benAlert1 = sql(`select alerted_at from game_chat_state where user_id = '${PEOPLE.ben.id}' and booking_id = '${soon}'`)
ok('…and an alert is noted for each', !!benAlert1 && sql(`select count(*) from game_chat_state where booking_id = '${soon}' and alerted_at is not null`) === '2')
await ap.locator('[data-testid=chat-quick] button').first().click()
await ap.waitForTimeout(1200)
ok('A quick reply sends in one tap', sql(`select count(*) from game_chat_messages where booking_id = '${soon}' and body = 'Running 5 late'`) === '1')
ok('Still one bell line each, now showing the latest message', sql(`select count(*) from notifications where type = 'chat:${soon}' and read = false`) === '2' && /Running 5 late/.test(sql(`select message from notifications where type = 'chat:${soon}' and user_id = '${PEOPLE.ben.id}'`)))
ok('No second phone alert within 10 minutes', sql(`select alerted_at from game_chat_state where user_id = '${PEOPLE.ben.id}' and booking_id = '${soon}'`) === benAlert1)
ok('Alice sees who still owes', (await ap.locator('[data-testid=chat-player]:visible, [data-testid=chat-party]:visible').allInnerTexts()).some(t => /Cara[\s\S]*To pay/.test(t)))
ok('Alice (3 players) is offered "Need a 4th?"', await ap.locator('[data-testid=chat-fourth]').count() === 1)

const bn = await open(b, 'ben'); const bp = bn.page
await visit(bp, '/home')
const unread = await api(bp, `/api/chat/unread?ids=${soon}`)
ok('Ben has 2 new messages waiting', unread.d?.counts?.[soon] === 2, JSON.stringify(unread.d))
await visit(bp, `/chat/${soon}`)
await bp.locator('[data-testid=chat-theirs]').first().waitFor({ timeout: 8000 }).catch(() => {})
ok("Ben reads Alice's messages, with her name", await bp.locator('[data-testid=chat-theirs]').count() === 2 && /Alice/.test(await bp.locator('[data-testid=chat-messages]').innerText()))
ok('Opening the chat clears his bell line and the count', sql(`select count(*) from notifications where type = 'chat:${soon}' and user_id = '${PEOPLE.ben.id}' and read = false`) === '0' && (await api(bp, `/api/chat/unread?ids=${soon}`)).d?.counts?.[soon] === undefined)
ok('Ben has paid, so no pay card for him', await bp.locator('[data-testid=chat-pay]').count() === 0)
ok('Only the booker is offered "Need a 4th?"', await bp.locator('[data-testid=chat-fourth]').count() === 0)
await ap.reload({ waitUntil: 'networkidle' })
ok('Alice sees "Seen by 1" under her last message', /Seen by 1/.test(await ap.locator('[data-testid=chat-seen]').innerText().catch(() => '')))

const cr = await open(b, 'cara'); const cp = cr.page
await visit(cp, `/chat/${soon}`)
await cp.locator('[data-testid=chat-pay]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Cara owes her share, so she can pay right in the chat', /\$20\.00/.test(await cp.locator('[data-testid=chat-pay]').innerText().catch(() => '')) && await cp.locator('[data-testid=chat-pay-button]').count() === 1)

// Need a 4th: the empty spot goes on Open play with the three players already in.
await ap.locator('[data-testid=chat-fourth-button]').click()
await ap.locator('[data-testid=chat-on-open-play]').waitFor({ timeout: 8000 }).catch(() => {})
ok('"Find a player" puts the game on Open play', sql(`select count(*) from open_matches where booking_id = '${soon}' and status = 'open' and visibility = 'public' and spots_total = 4`) === '1')
ok('…with all three players already in, so 1 spot shows', sql(`select count(*) from open_match_players where status = 'accepted' and match_id = (select id from open_matches where booking_id = '${soon}')`) === '3' && /1 spot left/.test(await ap.locator('[data-testid=chat-on-open-play]').innerText().catch(() => '')))
ok('…and the chat says so in grey', /put the empty spot on Open play/.test(await ap.locator('[data-testid=chat-update]').last().innerText().catch(() => '')))
ok('Asking twice is refused', (await api(ap, `/api/chat/${soon}`, 'PATCH', { action: 'fourth' })).status === 400)

// Someone not in the game can ask a question while there's a spot.
const ow = await open(b, 'owner'); const op = ow.page
await visit(op, `/chat/${soon}`)
await op.locator('[data-testid=chat-guest]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Someone thinking of joining can read the open game and is told they are not in it yet', await op.locator('[data-testid=chat-guest]').count() === 1 && await op.locator('[data-testid=chat-quick]').count() === 0)
const ask = await api(op, `/api/chat/${soon}`, 'POST', { text: 'What level are you playing at?' })
ok('…and ask a question', ask.status === 200)
await ap.reload({ waitUntil: 'networkidle' })
ok('The players see it marked "not in the game yet"', /not in the game yet/.test(await ap.locator('[data-testid=chat-messages]').innerText()))
r = await visit(op, `/chat/${past}`)
await op.locator('[data-testid=chat-error]').waitFor({ timeout: 8000 }).catch(() => {})
ok('A private game stays private', await op.locator('[data-testid=chat-error]').count() === 1 && (await api(op, `/api/chat/${past}`)).status === 403)

// Report and mute.
const guestMsg = sql(`select id from game_chat_messages where booking_id = '${soon}' and body like 'What level%'`)
ok('Report: the club owner is told, with the message', (await api(bp, '/api/chat/message', 'POST', { id: guestMsg, action: 'report' })).status === 200 && Number(sql(`select count(*) from notifications where type = 'chat_report' and message like '%What level%'`)) >= 1)
ok('One report does not hide it', sql(`select hidden_at is null from game_chat_messages where id = '${guestMsg}'`) === 't')
await api(cp, '/api/chat/message', 'POST', { id: guestMsg, action: 'report' })
ok('A second player reporting it hides it', sql(`select hidden_at is not null from game_chat_messages where id = '${guestMsg}'`) === 't')
ok("You can't report your own message", (await api(op, '/api/chat/message', 'POST', { id: guestMsg, action: 'report' })).status === 400)
await bp.reload({ waitUntil: 'networkidle' })
await bp.locator('[data-testid=chat-mute]').click()
await bp.waitForTimeout(1200)
ok('Mute is saved', sql(`select muted from game_chat_state where user_id = '${PEOPLE.ben.id}' and booking_id = '${soon}'`) === 't' && await bp.locator('[data-testid=chat-mute][aria-pressed=true]').count() === 1)
await visit(bp, '/tournaments'); await visit(cp, '/tournaments') // Ben and Cara leave the chat: while it is open, new messages count as read
await api(ap, `/api/chat/${soon}`, 'POST', { text: 'See you all there' })
ok('A muted player gets no bell line', sql(`select count(*) from notifications where type = 'chat:${soon}' and user_id = '${PEOPLE.ben.id}' and read = false`) === '0')
ok('…but the others still do', sql(`select count(*) from notifications where type = 'chat:${soon}' and user_id = '${PEOPLE.cara.id}' and read = false`) === '1')

// Same time next week?
await visit(ap, `/chat/${past}`)
await ap.locator('[data-testid=chat-rematch-ask]').waitFor({ timeout: 8000 }).catch(() => {})
ok('After a game: "Play again?" is offered', await ap.locator('[data-testid=chat-rematch-ask]').count() === 1)
ok('…but not before one', (await api(ap, `/api/chat/${soon}`, 'PATCH', { action: 'rematch' })).status === 400)
await ap.locator('[data-testid=chat-rematch-button]').click()
await ap.locator('[data-testid=chat-rematch]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Asking posts the question with the date a week on, and Alice counts as in', await ap.locator('[data-testid=chat-rematch]').count() === 1 && /^\s*(You|Alice)/.test(await ap.locator('[data-testid=chat-rematch-tally]').innerText()) && await ap.locator('[data-testid=chat-rematch-tally] [data-glyph=thumb]').count() === 1)
const rm = sql(`select id from game_chat_messages where booking_id = '${past}' and kind = 'rematch'`)
ok('Only asked once', (await api(bp, `/api/chat/${past}`, 'PATCH', { action: 'rematch' })).status === 400)
await visit(bp, `/chat/${past}`)
await bp.locator('[data-testid=chat-rematch-yes]').click()
await bp.waitForTimeout(1000)
ok("Ben taps I'm in", sql(`select count(*) from game_chat_votes where message_id = '${rm}' and yes`) === '2')
ok('Not everyone in yet, so no Book it', await ap.locator('[data-testid=chat-rematch-book]').count() === 0)
await api(cp, '/api/chat/message', 'POST', { id: rm, yes: true })
await ap.reload({ waitUntil: 'networkidle' })
await ap.locator('[data-testid=chat-rematch-book]').waitFor({ timeout: 8000 }).catch(() => {})
const href = await ap.locator('[data-testid=chat-rematch-book]').getAttribute('href').catch(() => '')
ok('Everyone in: "Book it and split" with the same time a week on and both friends', href?.includes(`date=${day(6)}`) && href?.includes('at=06:00') && href?.includes(PEOPLE.ben.id) && href?.includes(PEOPLE.cara.id), href)
ok('…and the chat says everyone is in', /Everyone's in for next week/.test(await ap.locator('[data-testid=chat-messages]').innerText()))
await ap.locator('[data-testid=chat-rematch-book]').click()
await ap.waitForURL(/\/book/, { timeout: 10000 }).catch(() => {})
await ap.waitForTimeout(2500)
ok('…which opens booking with Ben and Cara added', /Ben|Cara/.test(await ap.locator('body').innerText()) && ap.url().includes('/book'))
ok('…and the booking link remembers the question', href?.includes(`rematch=${rm}`), href)

// Booked from the chat: everyone else gets Pay my share right on the question.
const next = insert(`insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  values ('${PEOPLE.alice.id}', '${court(1)}', '${day(6)}', make_time(6, 0, 0), make_time(7, 30, 0), 90, 'pending', 80, 'card', '${NOTE}') returning id`)
for (const who of ['ben', 'cara']) sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${next}', '${PEOPLE.alice.id}', '${PEOPLE[who].id}', 26.67, 'pending')`)
ok("Only the player who booked it can link it", (await api(cp, '/api/chat/rematch', 'POST', { messageId: rm, bookingId: next })).status === 400)
ok('A booking on another day is refused', (await api(ap, '/api/chat/rematch', 'POST', { messageId: rm, bookingId: soon })).status === 400)
ok('The booking screen links the new booking to the question', (await api(ap, '/api/chat/rematch', 'POST', { messageId: rm, bookingId: next })).status === 200 && sql(`select meta->>'bookedId' from game_chat_messages where id = '${rm}'`) === next)
ok('…the chat says so and the others are alerted', /booked next week's court/.test(sql(`select body from game_chat_messages where booking_id = '${past}' and kind = 'update' order by created_at desc limit 1`)) && sql(`select count(*) from notifications where type = 'chat:${past}' and user_id = '${PEOPLE.cara.id}' and read = false`) === '1')
await visit(bp, `/chat/${past}`)
await bp.locator('[data-testid=chat-rematch-pay]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Ben sees "Pay my share" with his amount', /Pay my share · \$26\.67/.test(await bp.locator('[data-testid=chat-rematch-pay]').innerText().catch(() => '')))
ok('…and a link to next week\'s chat', await bp.locator(`[data-testid=chat-rematch-next][href="/chat/${next}"]`).count() === 1)
const payReq = bp.waitForRequest(r => r.url().includes('/api/pay-split') && r.method() === 'POST', { timeout: 8000 }).catch(() => null)
await bp.locator('[data-testid=chat-rematch-pay]').click()
const req = await payReq
ok('Tapping it goes to payment for his share', !!req && JSON.parse(req.postData() ?? '{}').splitId === sql(`select id from booking_splits where booking_id = '${next}' and user_id = '${PEOPLE.ben.id}'`))
await visit(ap, `/chat/${past}`)
await ap.locator('[data-testid=chat-rematch-booked]').waitFor({ timeout: 8000 }).catch(() => {})
ok('Alice (who booked and paid) sees it is sorted, with no pay button', await ap.locator('[data-testid=chat-rematch-paid]').count() === 1 && await ap.locator('[data-testid=chat-rematch-pay]').count() === 0)
ok('Book it is gone once it is booked', await ap.locator('[data-testid=chat-rematch-book]').count() === 0)

// Edit and delete your own messages (071).
await visit(ap, `/chat/${soon}`)
await ap.locator('[data-testid=chat-input]').waitFor({ timeout: 8000 }).catch(() => {})
await ap.locator('[data-testid=chat-input]').fill('See you at 6:30'); await ap.locator('[data-testid=chat-input]').press('Enter')
await ap.waitForTimeout(1200)
const mid = sql(`select id from game_chat_messages where booking_id = '${soon}' and body = 'See you at 6:30'`)
await ap.locator('[data-testid=chat-mine-bubble]', { hasText: 'See you at 6:30' }).click()
await ap.locator('[data-testid=chat-menu]').waitFor({ timeout: 5000 }).catch(() => {})
ok('Tapping your own message opens Edit, Copy and Delete', await ap.locator('[data-testid=chat-menu-edit]').count() === 1 && await ap.locator('[data-testid=chat-menu-copy]').count() === 1 && await ap.locator('[data-testid=chat-menu-delete]').count() === 1)
await ap.locator('[data-testid=chat-menu-edit]').click()
ok('Edit puts the words in the box with an Editing strip', await ap.locator('[data-testid=chat-editing]').count() === 1 && await ap.locator('[data-testid=chat-input]').inputValue() === 'See you at 6:30')
await ap.locator('[data-testid=chat-input]').fill('See you at 6:45'); await ap.locator('[data-testid=chat-send]').click()
await ap.waitForTimeout(1500)
ok('Saving changes the message, not a new one', sql(`select body || '|' || (edited_at is not null) from game_chat_messages where id = '${mid}'`) === 'See you at 6:45|true' && sql(`select count(*) from game_chat_messages where booking_id = '${soon}' and body like 'See you at%'`) === '1', sql(`select string_agg(body || ':' || (edited_at is not null), ' / ') from game_chat_messages where booking_id = '${soon}'`))
ok('…and it says "edited"', await ap.locator('[data-testid=chat-edited]').count() >= 1 && await ap.locator('[data-testid=chat-editing]').count() === 0)
const benView = await api(cp, `/api/chat/${soon}`)
const seenByBen = (benView.d?.view?.messages ?? benView.d?.messages ?? []).find(m => m.id === mid) ?? { status: benView.status, keys: Object.keys(benView.d ?? {}) }
ok('Cara sees the new words, marked edited, and can\'t change them', seenByBen?.body === 'See you at 6:45' && seenByBen?.edited === true && seenByBen?.canChange === false, JSON.stringify(seenByBen))
ok('Cara can\'t edit or delete Alice\'s message', (await api(cp, '/api/chat/message', 'POST', { id: mid, action: 'edit', text: 'hacked' })).status === 404 && (await api(cp, '/api/chat/message', 'POST', { id: mid, action: 'delete' })).status === 404)
await ap.locator('[data-testid=chat-mine-bubble]', { hasText: 'See you at 6:45' }).click()
await ap.locator('[data-testid=chat-menu-delete]').click()
ok('Delete asks once first', await ap.locator('[data-testid=chat-delete-sheet]').count() === 1)
await ap.locator('[data-testid=chat-delete-confirm]').click()
await ap.waitForTimeout(1500)
ok('…then everyone sees "Message deleted", with Undo offered', sql(`select deleted_at is not null from game_chat_messages where id = '${mid}'`) === 't' && await ap.locator('[data-testid=chat-deleted]').count() >= 1 && await ap.locator('[data-testid=chat-undo-delete]').count() === 1)
const benAfterD = (await api(cp, `/api/chat/${soon}`)).d; const benAfter = (benAfterD?.view?.messages ?? benAfterD?.messages ?? []).find(m => m.id === mid)
ok('…and the words are gone for Cara too', benAfter?.deleted === true && benAfter?.body === '', JSON.stringify(benAfter))
await ap.locator('[data-testid=chat-undo-delete]').click()
await ap.waitForTimeout(1500)
ok('Undo brings it back', sql(`select deleted_at is null from game_chat_messages where id = '${mid}'`) === 't')
sql(`update game_chat_messages set created_at = now() - interval '20 minutes' where id = '${mid}'`)
await visit(ap, `/chat/${soon}`); await ap.locator('[data-testid=chat-mine-bubble]', { hasText: 'See you at 6:45' }).click()
ok('After 15 minutes: Copy only, no Edit or Delete', await ap.locator('[data-testid=chat-menu-copy]').count() === 1 && await ap.locator('[data-testid=chat-menu-edit]').count() === 0 && await ap.locator('[data-testid=chat-menu-delete]').count() === 0)
ok('…and the server says no too', (await api(ap, '/api/chat/message', 'POST', { id: mid, action: 'edit', text: 'late' })).status === 400 && (await api(ap, '/api/chat/message', 'POST', { id: mid, action: 'delete' })).status === 400)
await ap.keyboard.press('Escape').catch(() => {})

// Closed a week after.
await visit(ap, `/chat/${old}`)
await ap.locator('[data-testid=chat-closed], [data-testid=chat-empty]').first().waitFor({ timeout: 8000 }).catch(() => {})
ok('A game from 10 days ago: the chat is closed', await ap.locator('[data-testid=chat-input]').count() === 0 && (await api(ap, `/api/chat/${old}`, 'POST', { text: 'hi' })).status === 400)

// Not signed in, made-up games, empty messages.
ok('An empty message is refused', (await api(ap, `/api/chat/${soon}`, 'POST', { text: '   ' })).status === 400)
ok('A made-up game is not found', (await api(ap, '/api/chat/00000000-0000-0000-0000-000000000000')).status === 404)

// Buttons into the chat.
await visit(bp, '/mybookings')
// A joined game is a closed row (like your own games): the new-messages count shows on it; tap it open for Chat.
const joinedRow = bp.locator(`#booking-${soon} [data-testid=joined-row]`)
await joinedRow.locator('[data-testid=booking-chat-unread]').waitFor({ timeout: 8000 }).catch(() => {})
const rowCount = await joinedRow.locator('[data-testid=booking-chat-unread]').innerText().catch(() => '')
await joinedRow.click().catch(() => {})
await bp.locator(`a[href="/chat/${soon}"]`).first().waitFor({ timeout: 8000 }).catch(() => {})
ok("My bookings: Chat on a game Ben joined, with his new-messages count", /1/.test(rowCount) && await bp.locator(`a[href="/chat/${soon}"]`).count() >= 1 && /1/.test(await bp.locator(`a[href="/chat/${soon}"] [data-testid=chat-unread]`).first().innerText().catch(() => '')), `row "${rowCount}"`)
await visit(ap, '/mybookings')
for (let i = 0; i < 10 && !(await ap.locator(`a[href="/chat/${soon}"]`).count()); i++) {
  const rows = ap.locator('[data-testid=booking-row]')
  if (await rows.count() <= i) break
  await rows.nth(i).click(); await ap.waitForTimeout(400)
  if (!(await ap.locator(`a[href="/chat/${soon}"]`).count())) await ap.locator('[data-testid=booking-close]').first().click().catch(() => {})
}
ok('…and on Alice\'s booking once opened', await ap.locator(`a[href="/chat/${soon}"]`).count() >= 1)
const ph = await open(b, 'cara', { ...devices['iPhone 13'] }); const pp = ph.page
await visit(pp, `/chat/${soon}`)
await pp.locator('[data-testid=chat-input]').waitFor({ timeout: 8000 }).catch(() => {})
const boxBottom = await pp.locator('[data-testid=chat-input]').boundingBox()
const bar = await pp.locator('[data-testid=tab-bar]').boundingBox()
ok('On a phone the message box sits above the bottom bar', !!boxBottom && !!bar && boxBottom.y + boxBottom.height <= bar.y + 1, JSON.stringify({ boxBottom, bar }))
ok('…and nothing runs off the side', !(await pp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)))
await visit(pp, '/find-a-game')
ok('Open play shows Chat on a game you are in', await pp.locator(`a[href="/chat/${soon}"]`).count() >= 1)

ok('No page errors', [...a.errors, ...bn.errors, ...cr.errors, ...ow.errors, ...ph.errors].length === 0, [...a.errors, ...bn.errors, ...cr.errors, ...ow.errors, ...ph.errors].join(' | '))
clean()
await done(b)
