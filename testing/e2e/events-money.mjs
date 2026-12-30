// Tournaments and leagues when it doesn't go to plan: paying twice, paying after leaving, after the spot has gone or after
// it has started, the club changing the list by hand, a league started twice, and a league match that is moved or cancelled.
import { execFileSync } from 'node:child_process'
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
const psql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), R = 'set session_replication_role = replica;'
const idIn = t => t.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l)), { alice, ben, cara } = PEOPLE, CLUB = 'auckland-takapuna', T = `(now() at time zone 'Pacific/Auckland')::date`
const day = n => psql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`), dow = n => Number(psql(`select extract(dow from ${T} + ${n})`))
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const back = async u => (await (await fetch('http://localhost:12111/test/refunds')).json()).some(r => r.payment_intent === `pi_test_${u.split('_').pop()}`)
const last = (w, like) => psql(`select message from notifications where user_id = '${w.id}' and message ilike '${like}' order by created_at desc limit 1`)
const X = ['Mia Ross', 'Tom Hale', 'Jo Kerr', 'Ari Lane', 'Priya Shah', 'Leo Martin'].map((name, i) => ({ id: `d1000000-0000-0000-0000-00000000000${i + 1}`, name }))
const LG = `(select id from leagues where name like 'EM %')`, TS = `(select id from tournaments where name like 'EM %')`
const clean = () => psql(`${R} delete from booking_splits where booking_id in (select booking_id from league_matches where league_id in ${LG}); delete from game_chat_messages where booking_id in (select booking_id from league_matches where league_id in ${LG}); delete from bookings where id in (select booking_id from league_matches where league_id in ${LG}); delete from league_matches where league_id in ${LG}; delete from league_teams where league_id in ${LG}; delete from leagues where name like 'EM %'; delete from tournament_entries where tournament_id in ${TS}; delete from tournament_matches where tournament_id in ${TS}; delete from tournament_players where tournament_id in ${TS}; delete from tournaments where name like 'EM %'; delete from notifications where user_id in ('${alice.id}', '${ben.id}', '${cara.id}') or message like '%left EM %'; delete from profiles where id::text like 'd1000000%'; delete from auth.users where id::text like 'd1000000%'`)
clean(); for (const x of X) psql(`${R} insert into auth.users (id, email) values ('${x.id}', '${x.id.slice(-2)}@em.test'); insert into profiles (id, full_name, skill_rating) values ('${x.id}', '${x.name}', 3) on conflict (id) do update set full_name = excluded.full_name`)
const was = psql(`select membership_tier || '=' || coalesce(home_venue_slug, '') from profiles where id = '${ben.id}'`).split('=')
const b = await chromium.launch(), all = [], SE = { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }
const who = async (n, o = SE) => { const s = await open(b, n, o); all.push(s); await visit(s.page, '/tournaments'); return s.page }
const [op, ap, bp, cp] = await Promise.all([who('owner', {}), who('alice'), who('ben'), who('cara')])
const post = (p, u, x) => p.evaluate(async ([a, c]) => { const r = await fetch(a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [u, x])
const pay = async (p, url) => { const q = await p.context().newPage(); await q.goto(url); await q.getByTestId('pay').click(); await q.waitForTimeout(1500); await q.close() }

// ── Tournaments
const mk = async (name, o = {}) => (await post(op, '/api/tournaments', { name: `EM ${name}`, format: o.format ?? 'americano', venueSlug: CLUB, date: day(9), courtIds: ['tak-1', 'tak-2'], pointsToWin: 24, totalRounds: 3, settings: o.settings ?? {}, playerIds: [], guestNames: o.guests ?? [], signup: { signupOpen: true, entryDollars: '25', maxPlayers: o.max ?? '8', refundHours: 24, waitlist: true, startTime: '18:00' } })).j.id
const go = (p, t, action, x = {}) => post(p, '/api/tournaments/entry', { tournamentId: t, action, ...x })
const st = (t, w) => psql(`select coalesce(string_agg(status, ',' order by created_at), '') from tournament_entries where tournament_id = '${t}' and user_id = '${w.id}'`), inIt = (t, w) => psql(`select count(*) from tournament_players where tournament_id = '${t}' and player_id = '${w.id}'`) === '1'
const t1 = await mk('One'), j1 = await go(ap, t1, 'join'), j2 = await go(ap, t1, 'join'); await pay(ap, j1.j.url); await pay(ap, j2.j.url)
ok('Paying a tournament entry twice: the second payment goes back, and you’re still in', !await back(j1.j.url) && await back(j2.j.url) && inIt(t1, alice) && st(t1, alice) === 'paid' && /already paid/.test(last(alice, '%already paid%')), `${st(t1, alice)} ${last(alice, '%One%')}`)
const j3 = await go(bp, t1, 'join'); await go(bp, t1, 'leave'); await pay(bp, j3.j.url)
ok('Paying after you left: refunded, and not put back in', await back(j3.j.url) && !inIt(t1, ben), st(t1, ben))
const t2 = await mk('Full', { max: '4', guests: ['Gus One', 'Gil Two', 'Gia Three'] }), j4 = await go(bp, t2, 'join'); psql(`update tournament_entries set created_at = now() - interval '35 minutes' where tournament_id = '${t2}'`)
const j5 = await go(cp, t2, 'join'); await pay(cp, j5.j.url); const again = await go(bp, t2, 'join')
ok('Coming back to pay when your hold ran out and it’s full: the waiting list, not a payment', !again.j.url && again.j.waiting === 1, JSON.stringify(again))
await pay(bp, j4.j.url)
ok('…and paying the old page is refunded: never more players than spots', await back(j4.j.url) && psql(`select count(*) from tournament_players where tournament_id = '${t2}'`) === '4' && st(t2, ben).includes('waiting'), `${psql(`select count(*) from tournament_players where tournament_id = '${t2}'`)} ${st(t2, ben)}`)
const t3 = await mk('Pairs', { format: 'groups_knockout', settings: { groups: 2, advance: 1 } }), j6 = await go(ap, t3, 'join'); psql(`${R} update tournaments set status = 'in_progress' where id = '${t3}'`); await pay(ap, j6.j.url)
ok('Paying after the draw was made: refunded and told, not left out of it', await back(j6.j.url) && !inIt(t3, alice) && /Pairs/.test(last(alice, '%Pairs%refund%')), `${st(t3, alice)} ${last(alice, '%Pairs%')}`)
const t4 = await mk('Hand'), j7 = await go(ap, t4, 'join'); await pay(ap, j7.j.url); const row = psql(`select id from tournament_players where tournament_id = '${t4}' and player_id = '${alice.id}'`), rm = await post(op, '/api/tournaments/roster', { tournamentId: t4, action: 'remove', rowId: row })
ok('The club taking a paid player off the list: refunded and told', rm.s === 200 && await back(j7.j.url) && st(t4, alice) === 'refunded' && /removed you from EM Hand/.test(last(alice, '%Hand%')), `${rm.s} ${st(t4, alice)} ${last(alice, '%Hand%')}`)
const j8 = await go(bp, t4, 'join'); await post(op, '/api/tournaments/roster', { tournamentId: t4, action: 'add', playerId: ben.id }); await pay(bp, j8.j.url)
ok('Added by the club while on the payment page: in once, and not charged', inIt(t4, ben) && await back(j8.j.url), st(t4, ben))
const t5 = await mk('Price'); await go(ap, t5, 'join'); psql(`update tournaments set entry_cents = 3000 where id = '${t5}'`); const j9 = await go(ap, t5, 'join'); await pay(ap, j9.j.url)
ok('The entry remembers what was really paid', psql(`select amount_cents from tournament_entries where tournament_id = '${t5}'`) === '3000' && st(t5, alice) === 'paid', psql(`select amount_cents from tournament_entries where tournament_id = '${t5}'`))
psql(`${R} update tournaments set members_only = true where id = '${t5}'; update profiles set membership_tier = 'club', home_venue_slug = 'auckland-albany' where id = '${ben.id}'`); const mo = await go(bp, t5, 'join')
psql(`${R} update profiles set home_venue_slug = '${CLUB}' where id = '${ben.id}'`); const mo2 = await go(bp, t5, 'join'); psql(`${R} update profiles set membership_tier = '${was[0]}', home_venue_slug = ${was[1] ? `'${was[1]}'` : 'null'} where id = '${ben.id}'`)
ok('Members only means members of this club', mo.s === 403 && mo2.s === 200, `${mo.s} ${mo2.s}`)

// ── Leagues
const courts = psql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name`).split('\n').slice(0, 3)
const league = (name, cents = 6000) => idIn(psql(`${R} insert into leagues (venue_slug, name, night, start_time, end_time, match_minutes, starts_on, division_size, entry_cents, court_ids, status) values ('${CLUB}', 'EM ${name}', ${dow(16)}, '07:00', '13:00', 60, ${T} + 16, 4, ${cents}, array[${courts.map(c => `'${c}'`).join(',')}]::uuid[], 'signup') returning id`))
const team = (l, a, c, status = 'paid', age = 0) => idIn(psql(`${R} insert into league_teams (league_id, player1, player2, status, created_at) values ('${l}', '${a.id}', '${c.id}', '${status}', now() - interval '${age} minutes') returning id`))
const act = (p, l, action, x = {}) => post(p, `/api/leagues/${l}`, { action, ...x }), lt = l => psql(`select coalesce(string_agg(status, ',' order by created_at), '') from league_teams where league_id = '${l}'`)
const l1 = league('Pay'), e1 = await act(ap, l1, 'enter', { partnerId: ben.id }); await visit(ap, `/leagues/${l1}`)
ok('League: not paid yet says so, with Finish paying', !/You're in!/.test(await ap.innerText('[data-testid=league-mine]')) && await ap.locator('[data-testid=league-finish-pay]').count() === 1 && /0 pairs in/.test(await ap.innerText('[data-testid=league-hero]')), (await ap.innerText('[data-testid=league-mine]')).replace(/\n/g, ' '))
const e2 = await act(ap, l1, 'enter', { partnerId: ben.id }); await pay(ap, e1.j.url); if (e2.j.url) await pay(ap, e2.j.url)
ok('Paying a league entry twice: the second payment goes back', !!e2.j.url && !await back(e1.j.url) && await back(e2.j.url) && lt(l1) === 'paid' && /already paid/.test(last(alice, '%already paid%')), `${JSON.stringify(e2).slice(0, 120)} ${lt(l1)}`)
const reach = psql(`select coalesce(managed_venue_slug, '') from profiles where id = '${PEOPLE.owner.id}'`); psql(`${R} update profiles set managed_venue_slug = '${CLUB}' where id = '${PEOPLE.owner.id}'`) // the club's own investor, who gets its notes
await act(bp, l1, 'withdraw'); psql(`${R} update profiles set managed_venue_slug = ${reach ? `'${reach}'` : 'null'} where id = '${PEOPLE.owner.id}'`)
ok('Leaving before a league starts: the entry goes back in full, whoever of the pair leaves', await back(e1.j.url) && lt(l1) === 'withdrawn' && /refunded to your card/.test(last(alice, '%took your pair out%')) && Number(psql(`select count(*) from notifications where message like '%left EM Pay before it started. Their $60.00 entry has been refunded%'`)) >= 1, `${lt(l1)} ${last(alice, '%Pay%')}`)
const l2 = league('Late'); [[X[0], X[1]], [X[2], X[3]], [X[4], X[5]]].forEach(([p, q]) => team(l2, p, q)); const e3 = await act(cp, l2, 'enter', { partnerId: ben.id })
const starts = await Promise.all([act(op, l2, 'start'), act(op, l2, 'start')]), n = Number(psql(`select count(*) from league_matches where league_id = '${l2}'`)), bk = Number(psql(`select count(*) from bookings where id in (select booking_id from league_matches where league_id = '${l2}') and status = 'confirmed'`))
ok('Start pressed twice: one set of matches and courts', n === 3 && bk === 3 && starts.filter(s => s.s === 200).length === 1 && psql(`select count(*) from bookings where notes like 'League: EM Late%' and status = 'confirmed'`) === '3', `${n} ${bk} ${starts.map(s => s.s)}`)
await pay(cp, e3.j.url)
ok('Paying after the league started: refunded and told, not left without a match', await back(e3.j.url) && !lt(l2).includes('unpaid') && lt(l2).split(',').filter(x => x === 'paid').length === 3 && /started/.test(last(cara, '%Late%')), `${lt(l2)} ${last(cara, '%Late%')}`)
const l3 = league('Block'); team(l3, X[0], ben, 'unpaid', 60); psql(`delete from notifications where user_id = '${ben.id}'`); const e4 = await act(cp, l3, 'enter', { partnerId: ben.id })
ok('Someone who named you as partner and never paid doesn’t keep you out', e4.s === 200 && !!e4.j.url, JSON.stringify(e4).slice(0, 160))
await act(cp, l3, 'withdraw'); ok('…and a partner who was never told they were in isn’t told they’re out', !last(ben, '%Block%'), last(ben, '%Block%'))
const l4 = league('Same', 0), both = await Promise.all([act(ap, l4, 'enter', { partnerId: ben.id }), act(bp, l4, 'enter', { partnerId: alice.id })])
ok('Both partners entering at the same moment: one pair', psql(`select count(*) from league_teams where league_id = '${l4}' and status <> 'withdrawn'`) === '1', both.map(x => x.s).join())
const l5 = league('Move', 0); [[alice, ben], [cara, X[0]], [X[1], X[2]]].forEach(([p, q]) => team(l5, p, q)); await act(op, l5, 'start')
const m = psql(`select m.id || '|' || m.booking_id from league_matches m join bookings k on k.id = m.booking_id where m.league_id = '${l5}' and k.user_id = '${alice.id}' limit 1`).split('|'), when = () => psql(`select to_char(date, 'YYYY-MM-DD') || ' ' || left(start_time::text, 5) || ' ' || (court_id = (select court_id from bookings where id = '${m[1]}')) from league_matches where id = '${m[0]}'`)
const cx = await post(ap, '/api/cancel-booking', { bookingId: m[1] })
ok('One player can’t cancel a league match for all four', cx.s === 400 && /league/i.test(cx.j.error) && psql(`select status from bookings where id = '${m[1]}'`) === 'confirmed', JSON.stringify(cx).slice(0, 200))
const mv = await post(ap, '/api/reschedule-booking', { bookingId: m[1], newDate: day(18), newStartTime: '14:00' })
ok('A league match that moves shows its new time in the league', mv.s === 200 && when() === `${day(18)} 14:00 true`, `${JSON.stringify(mv).slice(0, 120)} ${when()}`)
const mv2 = await post(op, '/api/admin/reschedule-booking', { bookingId: m[1], newDate: day(19), newStartTime: '15:00', newCourtId: courts[2] })
ok('…the same when the club moves it', mv2.s === 200 && when() === `${day(19)} 15:00 true`, `${JSON.stringify(mv2).slice(0, 120)} ${when()}`)

clean(); ok('No page errors', all.every(s => s.errors.length === 0), all.flatMap(s => s.errors).slice(0, 3).join(' | '))
await done(b)
