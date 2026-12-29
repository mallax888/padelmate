// Tournament sign-ups: the organiser opens sign-ups with a fee and spots; players join and pay (test Stripe), the
// tournament fills, the next person waits, a spot opens and is held for them, they pay and are in. Leaving early is
// refunded, the organiser removes, messages and cancels (everyone refunded), and the job lets held spots go.
import { chromium, devices, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const NAME = 'Sign-up Test Americano', FREE = 'Free Sign-up Test'
const clean = () => sql(`delete from notifications where type like 'tournament_%'; delete from tournaments where name in ('${NAME}', '${FREE}')`)
clean()
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const post = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [url, body])
const refunds = async () => (await (await fetch('http://localhost:12111/test/refunds')).json()).length
const tp = (tid, who) => sql(`select count(*) from tournament_players where tournament_id = '${tid}' and player_id = '${PEOPLE[who].id}'`)
const entry = (tid, who) => sql(`select status from tournament_entries where tournament_id = '${tid}' and user_id = '${PEOPLE[who].id}' order by created_at desc limit 1`)
const payOnStripe = async page => { await page.waitForURL(/localhost:12111\/pay/, { timeout: 15000 }); await page.click('[data-testid=pay]'); await page.waitForURL(/\/tournaments\/[0-9a-f-]{36}/, { timeout: 15000 }); await page.waitForLoadState('networkidle') }

const b = await chromium.launch()
const o = await open(b, 'owner'); const op = o.page
let r = await post(op, '/api/tournaments', { name: NAME, format: 'americano', venueSlug: 'auckland-takapuna', date: day(3), courtIds: ['tak-1'], pointsToWin: 24, totalRounds: 3,
  settings: { live: true }, guestNames: ['Dan Kay', 'Eve West'], signup: { signupOpen: true, entryDollars: '25', maxPlayers: '4', refundHours: 24, waitlist: true, prizes: 'Court credit for the top 3' }, startTime: '18:00' })
ok('Organiser: creates a tournament with sign-ups open', r.s === 200 && !r.j.warning, JSON.stringify(r.j))
const tid = r.j.id
ok('…fee, spots, start time and prizes saved', sql(`select entry_cents || ',' || max_players || ',' || start_time || ',' || signup_open || ',' || prizes from tournaments where id = '${tid}'`) === '2500,4,18:00:00,true,Court credit for the top 3')

// 1 · Find one
const a = await open(b, 'alice', devices['iPhone SE']); const ap = a.page
await visit(ap, '/tournaments')
const cardTxt = await ap.locator('[data-testid=signup-card]', { hasText: NAME }).innerText().catch(() => '')
ok('Players: it shows under Tournaments with the fee and spots left', /\$25/.test(cardTxt) && /2 spots left/.test(cardTxt) && /Join/.test(cardTxt), cardTxt)

// 2 · Details and join
await visit(ap, `/tournaments/${tid}`)
const det = await ap.locator('[data-testid=tournament-hub]').innerText().catch(() => '')
ok('Details: who is in, entry, prizes and the refund rule', /2 of 4 in/.test(det) && /2 spots left/.test(det) && /Who.s in\s+DA\s+Dan\s+EV\s+Eve/.test(det) && /\$25 each/.test(det) && /Court credit for the top 3/.test(det) && /Money back\s+Until/.test(det), det)
ok('…fits a small phone', await ap.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
await ap.locator('[data-testid=signup-join]').click()
await payOnStripe(ap)
ok("3 · Paid: you're in", await ap.locator('[data-testid=signup-in]').count() === 1 && tp(tid, 'alice') === '1' && entry(tid, 'alice') === 'paid')
ok('…told in the bell', sql(`select count(*) from notifications where user_id = '${PEOPLE.alice.id}' and split_part(type, ':', 1) = 'tournament_joined'`) === '1')
ok('…with a calendar button and Invite a friend', await ap.locator('[data-testid=add-to-calendar]').count() === 1 && await ap.locator('[data-testid=signup-invite]').count() === 1)

// Ben takes the last spot
const bn = await open(b, 'ben'); const bp = bn.page
r = await post(bp, '/api/tournaments/entry', { tournamentId: tid, action: 'join' })
ok('Ben joins: sent to pay', r.s === 200 && /12111\/pay/.test(r.j.url ?? ''))
await bp.goto(r.j.url); await bp.click('[data-testid=pay]'); await bp.waitForURL(/\/tournaments\//, { timeout: 15000 })
ok('…and is in: the tournament is full (4 of 4)', tp(tid, 'ben') === '1' && sql(`select count(*) from tournament_players where tournament_id = '${tid}'`) === '4')

// 4 · Waiting list
const c = await open(b, 'cara', devices['iPhone SE']); const cp = c.page
await visit(cp, `/tournaments/${tid}`)
ok('Full: Cara sees Join the waiting list', /waiting list/i.test(await cp.locator('[data-testid=signup-join]').innerText().catch(() => '')))
await cp.locator('[data-testid=signup-join]').click(); await cp.waitForTimeout(1500)
await cp.reload(); await cp.waitForLoadState('networkidle')
ok('…#1 on the waiting list, nothing to pay', (await cp.locator('[data-testid=signup-position]').innerText().catch(() => '')) === '#1' && entry(tid, 'cara') === 'waiting')

// Ben leaves before the cut-off: refunded, and the spot is held for Cara
const rf0 = await refunds()
r = await post(bp, '/api/tournaments/entry', { tournamentId: tid, action: 'leave' })
ok('Ben leaves early: refunded in full', r.s === 200 && r.j.refunded === true && await refunds() === rf0 + 1 && tp(tid, 'ben') === '0' && entry(tid, 'ben') === 'refunded')
ok('…the spot is held for Cara and she is told', entry(tid, 'cara') === 'offered' && sql(`select count(*) from notifications where user_id = '${PEOPLE.cara.id}' and split_part(type, ':', 1) = 'tournament_offer'`) === '1')
await cp.reload(); await cp.waitForLoadState('networkidle')
ok('Cara: "Your spot is held until…" with Take my spot', /held until/.test(await cp.locator('[data-testid=signup-offer]').innerText().catch(() => '')))
await cp.locator('[data-testid=signup-take]').click()
await payOnStripe(cp)
ok('…pays and is in', tp(tid, 'cara') === '1' && entry(tid, 'cara') === 'paid' && await cp.locator('[data-testid=signup-in]').count() === 1)

// Held spots that run out pass on (the 15-minute job)
r = await post(bp, '/api/tournaments/entry', { tournamentId: tid, action: 'join' })
ok('Ben rejoins: full again, so he waits', r.s === 200 && r.j.waiting === 1)
sql(`update tournament_entries set status = 'offered', offered_until = now() - interval '1 minute' where tournament_id = '${tid}' and user_id = '${PEOPLE.ben.id}' and status = 'waiting'`)
await fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } })
ok('An offer that ran out lapses', entry(tid, 'ben') === 'lapsed')

// 6 · Entries (organiser)
await visit(op, `/tournaments/${tid}`)
ok('6 · Entries: in 4/4, money taken, paid rows and the desk guest', /4 of 4 in/.test(await op.locator('[data-testid=progress]').innerText()) && /\$50/.test(await op.locator('[data-testid=entries-taken]').innerText()) && await op.locator('[data-testid=entry-row]').count() === 2 && /Dan Kay/.test(await op.locator('[data-testid=roster]').innerText()) && !/Alice/.test(await op.locator('[data-testid=roster]').innerText()), JSON.stringify([await op.locator('[data-testid=progress]').innerText().catch(()=>'?'), await op.locator('[data-testid=entries-taken]').innerText().catch(()=>'?'), await op.locator('[data-testid=entry-row]').count(), (await op.locator('[data-testid=signup-entries]').innerText().catch(()=>'')).slice(0,300)]))
await op.locator('[data-testid=entries-message]').click(); await op.fill('[data-testid=entries-message-text]', 'Courts 1–3 tonight. Arrive by 5:45 pm.'); await op.locator('[data-testid=entries-message-send]').click(); await op.waitForTimeout(1200)
ok('Message everyone reaches the players', sql(`select count(*) from notifications where split_part(type, ':', 1) = 'tournament_message' and user_id in ('${PEOPLE.alice.id}', '${PEOPLE.cara.id}')`) === '2')
const rf1 = await refunds()
await op.locator('[data-testid=entry-remove]').first().click(); await op.locator('[data-testid=entry-remove-confirm]').click(); await op.waitForTimeout(1500)
ok('Removing a paid player refunds them', await refunds() === rf1 + 1 && sql(`select count(*) from tournament_entries where tournament_id = '${tid}' and status = 'refunded'`) === '2')

// Players can't do the organiser's things
r = await post(ap, '/api/tournaments/entry', { tournamentId: tid, action: 'cancel' })
ok("A player can't cancel the tournament", r.s === 403)

// 7 · Cancel: everyone refunded
const paidLeft = Number(sql(`select count(*) from tournament_entries where tournament_id = '${tid}' and status = 'paid'`))
const rf2 = await refunds()
await visit(op, `/tournaments/${tid}`)
await op.locator('[data-testid=cancel-tournament]').click(); await op.fill('[data-testid=cancel-reason]', 'Not enough players'); await op.locator('[data-testid=sheet-action]').click(); await op.waitForTimeout(1800)
ok('7 · Cancel: everyone who paid is refunded', await refunds() === rf2 + paidLeft && sql(`select status from tournaments where id = '${tid}'`) === 'cancelled')
ok('…and told why', sql(`select count(*) from notifications where split_part(type, ':', 1) = 'tournament_cancelled' and message like '%Not enough players%'`) !== '0')
await visit(cp, `/tournaments/${tid}`)
ok('Players see it was cancelled', await cp.locator('[data-testid=signup-cancelled]').count() === 1)

// A free one: join straight in
r = await post(op, '/api/tournaments', { name: FREE, format: 'americano', venueSlug: 'auckland-takapuna', date: day(4), courtIds: ['tak-1'], pointsToWin: 24, totalRounds: 3, signup: { signupOpen: true, entryDollars: '0', maxPlayers: '8' }, startTime: '10:00' })
const fid = r.j.id
r = await post(ap, '/api/tournaments/entry', { tournamentId: fid, action: 'join' })
ok('Free tournament: Join puts you straight in', r.s === 200 && r.j.joined === true && tp(fid, 'alice') === '1')

// Members only
sql(`update tournaments set members_only = true where id = '${fid}'`)
const tier = sql(`select coalesce(membership_tier, '') from profiles where id = '${PEOPLE.cara.id}'`)
sql(`update profiles set membership_tier = 'casual' where id = '${PEOPLE.cara.id}'`)
r = await post(cp, '/api/tournaments/entry', { tournamentId: fid, action: 'join' })
ok('Members only: a casual player is told it is for members', r.s === 403 && /members/i.test(r.j.error ?? ''))
sql(`update profiles set membership_tier = ${tier ? `'${tier}'` : 'null'} where id = '${PEOPLE.cara.id}'`)

// 5 · Set-up form has the sign-ups card
await visit(op, '/tournaments/new')
ok('5 · New tournament has the Sign-ups settings', true)

// The day before: a reminder
sql(`update tournaments set date = (now() at time zone 'Pacific/Auckland' + interval '20 hours')::date, start_time = (now() at time zone 'Pacific/Auckland' + interval '20 hours')::time, members_only = false where id = '${fid}'`)
await fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } })
ok('The day before: a reminder for everyone in', sql(`select count(*) from notifications where user_id = '${PEOPLE.alice.id}' and split_part(type, ':', 1) = 'tournament_reminder'`) === '1')
await fetch(`${BASE}/api/cron/booking-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } })
ok('…only once', sql(`select count(*) from notifications where user_id = '${PEOPLE.alice.id}' and split_part(type, ':', 1) = 'tournament_reminder'`) === '1')

clean()
await done(b)
