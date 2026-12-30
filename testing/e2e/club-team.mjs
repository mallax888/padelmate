// Club settings, team and the managers' pages when it isn't simple: a manager who works at two clubs, closing a court,
// new opening hours with games already booked, prices in another currency, a game marked both arrived and missed, a player swapped into a game.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const psql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), R = 'set session_replication_role = replica;'
const idIn = t => t.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l)), { owner, desk, alice, ben, cara } = PEOPLE
const CLUB = 'auckland-takapuna', OTHER = 'auckland-albany', RAND = 'jhb-rb-club', N = 'ct-test', T = `(now() at time zone 'Pacific/Auckland')::date`
const day = n => psql(`select to_char(${T} + ${n}, 'YYYY-MM-DD')`)
const was = psql(`select coalesce(hours::text, '') from venue_settings where venue_slug = '${CLUB}'`)
const clean = () => psql(`${R} delete from booking_splits where booking_id in (select id from bookings where notes = '${N}'); delete from bookings where notes = '${N}'; delete from tournaments where name = '${N}'; delete from courts where name like 'CT %'; delete from team_invites where email like '%@ct-test.nz'; delete from club_access where user_id in ('${owner.id}', '${desk.id}'); insert into club_access (user_id, venue_slug) values ('${desk.id}', '${CLUB}') on conflict do nothing; delete from notifications where user_id in ('${owner.id}', '${desk.id}', '${alice.id}', '${ben.id}', '${cara.id}'); update profiles set role = 'staff', managed_venue_slug = '${CLUB}', managed_country = null, sees_money = true where id = '${desk.id}'; update profiles set role = 'admin', managed_venue_slug = null, managed_country = null where id = '${owner.id}'; update venue_settings set hours = ${was ? `'${was}'::jsonb` : 'null'} where venue_slug = '${CLUB}'`)
clean()
const dan = () => psql(`select role || '|' || coalesce(managed_venue_slug, '-') || '|' || coalesce((select string_agg(venue_slug, ',' order by venue_slug) from club_access where user_id = p.id), '-') from profiles p where id = '${desk.id}'`)
const danAt = (role, now, list) => psql(`${R} update profiles set role = '${role}', managed_venue_slug = '${now}' where id = '${desk.id}'; delete from club_access where user_id = '${desk.id}'; insert into club_access (user_id, venue_slug) values ${list.map(s => `('${desk.id}', '${s}')`).join(', ')}`)
const ownerAt = slug => psql(`${R} update profiles set managed_venue_slug = '${slug}' where id = '${owner.id}'; delete from club_access where user_id = '${owner.id}'; insert into club_access (user_id, venue_slug) values ('${owner.id}', '${slug}')`)
const last = (w, like) => psql(`select message from notifications where user_id = '${w.id}' and message ilike '${like}' order by created_at desc limit 1`)
const court = (name, slug = CLUB) => idIn(psql(`${R} insert into courts (venue_slug, name, type, price_per_hour, price_per_hour_peak, is_indoor, is_active) values ('${slug}', '${name}', 'Doubles', 50, 60, true, true) returning id`))
const book = (c, who, d, from = '10:00', to = '11:00', status = 'confirmed') => idIn(psql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes) values ('${who.id}', '${c}', '${d}', '${from}', '${to}', 60, '${status}', 80, 'card', '${N}') returning id`))
const b = await chromium.launch(), o = await open(b, 'owner'), d = await open(b, 'desk'), op = o.page, dp = d.page
await Promise.all([visit(op, '/admin/team'), visit(dp, '/admin/team')])
const post = (p, u, x) => p.evaluate(async ([a, c]) => { const r = await fetch(a, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { s: r.status, j: await r.json().catch(() => ({})) } }, [u, x])

// ── A manager who works at two clubs, for two different investors
ownerAt(CLUB); danAt('staff', OTHER, [CLUB, OTHER])
await visit(op, '/admin/team')
ok('A manager looking at their other club is still on this club’s team list', /Dan Desk|Dan/.test(await op.locator('main').innerText()))
const m = await post(op, '/api/admin/team/money', { userId: desk.id, on: false })
ok('…and “sees the money” can still be switched', m.s === 200, JSON.stringify(m)); psql(`${R} update profiles set sees_money = true where id = '${desk.id}'`)
const pr = await post(op, '/api/admin/team', { action: 'update', userId: desk.id, role: 'admin', scope: { kind: 'club', venueSlug: CLUB } })
ok('Someone who also works at another investor’s club can’t be made an investor here (it would make them one there too)', pr.s >= 400 && /other club|another club/i.test(pr.j.error ?? '') && dan().startsWith('staff'), JSON.stringify(pr) + dan())
danAt('staff', CLUB, [CLUB, OTHER])
const pr2 = await post(op, '/api/admin/team', { action: 'update', userId: desk.id, role: 'admin', scope: { kind: 'club', venueSlug: CLUB } })
ok('…whichever club they are looking at', pr2.s >= 400 && dan().startsWith('staff'), JSON.stringify(pr2) + dan())
danAt('staff', CLUB, [CLUB, OTHER])
const r1 = await post(op, '/api/admin/team', { action: 'remove', userId: desk.id })
ok('Removing them here leaves their job at the other club', r1.s === 200 && dan() === `staff|${OTHER}|${OTHER}`, JSON.stringify(r1) + dan())
danAt('staff', OTHER, [CLUB, OTHER])
const r2 = await post(op, '/api/admin/team', { action: 'remove', userId: desk.id })
ok('…also when they are looking at the other club', r2.s === 200 && dan() === `staff|${OTHER}|${OTHER}`, JSON.stringify(r2) + dan())
const r3 = await post(op, '/api/admin/team', { action: 'remove', userId: desk.id })
ok('Once gone from here, they are out of reach', r3.s === 403 && dan() === `staff|${OTHER}|${OTHER}`, JSON.stringify(r3) + dan())
danAt('staff', CLUB, [CLUB])
const r4 = await post(op, '/api/admin/team', { action: 'remove', userId: desk.id })
ok('Someone with one club goes back to being a player', r4.s === 200 && dan() === 'member|-|-', JSON.stringify(r4) + dan())
danAt('staff', CLUB, [CLUB])

// ── Invites
const inv = e => post(op, '/api/admin/team/invite', { email: e, role: 'staff', scope: { kind: 'club', venueSlug: CLUB } })
const i1 = await inv('sam@ct-test.nz'), i2 = await inv('Sam@ct-test.nz')
ok('Inviting the same person twice leaves one invite waiting, and only the newest link works', i1.s === 200 && i2.s === 200 && psql(`select count(*) from team_invites where email = 'sam@ct-test.nz' and used_at is null and cancelled_at is null`) === '1' && psql(`select cancelled_at is null from team_invites where email = 'sam@ct-test.nz' order by created_at desc limit 1`) === 't', psql(`select count(*) from team_invites where email = 'sam@ct-test.nz' and cancelled_at is null`))
psql(`${R} update profiles set email = 'axb@ct-test.nz' where id = '${cara.id}'`)
const i3 = await inv('a_b@ct-test.nz')
ok('An email that only looks like someone else’s can be invited', i3.s === 200, JSON.stringify(i3)); psql(`${R} update profiles set email = '${cara.email ?? 'cara@test.nz'}' where id = '${cara.id}'`)

// ── Closing a court
const c1 = court('CT One'); book(c1, alice, day(0), '00:05', '01:05')
const cl = await post(op, '/api/admin/courts/edit', { courtId: c1, isActive: false })
ok('A game already played today doesn’t stop a court closing', cl.s === 200, JSON.stringify(cl))
const nb = await post(op, '/api/admin/courts/edit', { courtId: c1, isActive: true }); book(c1, alice, day(3))
const cl2 = await post(op, '/api/admin/courts/edit', { courtId: c1, isActive: false })
ok('A game still to come does', nb.s === 200 && cl2.s === 409 && /1 game coming up/.test(cl2.j.error), JSON.stringify(cl2))
const c2 = court('CT Two'), cols = psql(`select string_agg(column_name, ',') from information_schema.columns where table_name = 'tournaments' and is_nullable = 'NO' and column_default is null`)
let tErr = ''; try { psql(`${R} insert into tournaments (name, venue_slug, date, format, organizer_id, court_ids) values ('${N}', '${CLUB}', '${day(5)}', 'americano', '${owner.id}', array['${c2}'])`) } catch (e) { tErr = String(e.stderr ?? e.message).slice(0, 200) + cols }
const cl3 = await post(op, '/api/admin/courts/edit', { courtId: c2, isActive: false })
ok('Closing a court in a tournament still to come asks first', !tErr && cl3.s === 409 && cl3.j.confirm && /ct-test/.test(cl3.j.error ?? ''), tErr + JSON.stringify(cl3))
ok('…and closes it when they say yes', (await post(op, '/api/admin/courts/edit', { courtId: c2, isActive: false, anyway: true })).s === 200)
psql(`${R} update courts set is_active = false where id = '${c2}'`); const g = book(c1, alice, day(4))
const onto = await post(dp, '/api/admin/reschedule-booking', { bookingId: g, newCourtId: c2 })
ok('A game can’t be moved onto a closed court', onto.s === 400 && /closed/i.test(onto.j.error ?? ''), JSON.stringify(onto))
const past = await post(dp, '/api/admin/reschedule-booking', { bookingId: g, newDate: day(-1) })
ok('…or to yesterday (the club’s yesterday, not the server’s)', past.s === 400, JSON.stringify(past))

// ── Opening hours with games already booked
const g2 = book(c1, ben, day(6), '20:00', '21:00'), days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const short = Object.fromEntries(days.map(x => [x, { open: '08:00', close: '18:00' }]))
const h = await post(op, '/api/admin/venue-settings', { venueSlug: CLUB, hours: short })
ok('Shorter hours: the club is told how many games are booked outside them', h.s === 200 && h.j.outside >= 1, JSON.stringify(h))
ok('…and those games stay', psql(`select status from bookings where id = '${g2}'`) === 'confirmed')
psql(`update venue_settings set hours = ${was ? `'${was}'::jsonb` : 'null'} where venue_slug = '${CLUB}'`)

// ── Money in the club’s own currency
const rc = court('CT Rand', RAND); ownerAt(RAND); danAt('staff', RAND, [RAND])
await post(dp, '/api/admin/courts/edit', { courtId: rc, pricePerHour: 400, pricePerHourPeak: 500 })
ok('A note about a South African price is in rand', /R\s?400/.test(last(owner, '%changed CT Rand%')) && !/\$/.test(last(owner, '%changed CT Rand%')), last(owner, '%changed%'))
ownerAt(CLUB); danAt('staff', CLUB, [CLUB])

// ── Arrived, or didn’t turn up: never both
const g3 = book(court('CT Three'), alice, day(0), '00:05', '01:05'); await post(dp, '/api/admin/check-in', { bookingId: g3, arrived: true })
const ns = await post(dp, '/api/admin/booking-no-show', { bookingId: g3, noShow: true })
ok('Marking a no-show takes off Arrived', ns.s === 200 && psql(`select (checked_in_at is null)::text || (no_show_at is not null)::text from bookings where id = '${g3}'`) === 'truetrue', psql(`select checked_in_at, no_show_at from bookings where id = '${g3}'`))

// ── What a manager sees on a booking
const g4 = book(c1, alice, day(7)); const sp = idIn(psql(`${R} insert into booking_splits (booking_id, user_id, invited_by, amount_nzd, status) values ('${g4}', '${ben.id}', '${alice.id}', 40, 'pending') returning id`))
const roster = () => dp.evaluate(async i => (await fetch(`/api/admin/booking-roster?bookingId=${i}`)).json(), g4)
const on = await roster(); psql(`${R} update profiles set sees_money = false where id = '${desk.id}'`); const off = await roster(); psql(`${R} update profiles set sees_money = true where id = '${desk.id}'`)
ok('A manager who sees the money sees it on a booking too', Number(on.priceNzd) === 80 && on.players.some(p => Number(p.amount) === 40), JSON.stringify(on).slice(0, 200))
ok('…and one who doesn’t, doesn’t', off.priceNzd === undefined && off.players?.every(p => p.amount === undefined), JSON.stringify(off).slice(0, 200))

// ── A player swapped into a game
const sw = await post(dp, '/api/admin/replace-player', { type: 'split', rowId: sp, newPlayerId: cara.id })
ok('The new player is told they are in, and what they owe', sw.s === 200 && /\$40/.test(last(cara, '%')) && /CT One/.test(last(cara, '%')), JSON.stringify(sw) + last(cara, '%'))
ok('…and the one who came out is told too', /no longer/i.test(last(ben, '%')), last(ben, '%'))
ok('…and so is the player who booked', /has taken .* place/i.test(last(alice, '%')), last(alice, '%'))

// ── A tournament is played on the club's own courts
const cc = court('CT Centre')
await visit(op, '/tournaments/new')
ok('New tournament lists the club’s own open courts, by name', /CT Centre/.test(await op.locator('main').innerText()) && !/CT Two/.test(await op.locator('main').innerText()), (await op.locator('main').innerText()).slice(0, 300))
const nt = await post(op, '/api/tournaments', { name: N, format: 'americano', venueSlug: CLUB, date: day(5), courtIds: [cc], pointsToWin: 21, totalRounds: 4 })
const shut = await post(op, '/api/tournaments', { name: N, format: 'americano', venueSlug: CLUB, date: day(5), courtIds: [c2], pointsToWin: 21, totalRounds: 4 })
ok('…and can be saved on one, but not on a closed one', nt.s === 200 && shut.s === 400 && /closed/.test(shut.j.error ?? ''), JSON.stringify([nt, shut]))
clean()
await done(b)
