// A busy evening: 60 players at the same moment, doing what the app does on their phones. Nobody may be double-booked,
// nothing may be sold twice, and nobody pays for something they didn't get.
import { ok, done, BASE, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q], { maxBuffer: 1e8 }).toString().trim().split('\n').filter(x => x !== 'SET').join('\n')
const R = 'set session_replication_role = replica;', C = 'auckland-takapuna', API = 'http://localhost:54321', N = Number(process.env.PLAYERS ?? 60)
const day = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`), courts = sql(`select id from courts where venue_slug = '${C}' and is_active order by name`).split('\n')
const anon = process.env.ANON ?? execFileSync('bash', ['-c', "grep ^NEXT_PUBLIC_SUPABASE_ANON_KEY .env.local | cut -d= -f2-"]).toString().trim()
// 60 players, each with their own log in.
sql(`insert into auth.users (email, encrypted_password, raw_user_meta_data) select 'rush' || i || '@test.nz', 'pw12345678', jsonb_build_object('full_name', 'Rush ' || i) from generate_series(1, ${N}) i on conflict do nothing`)
sql(`${R} insert into profiles (id, email, full_name) select id, email, raw_user_meta_data->>'full_name' from auth.users where email like 'rush%' on conflict (id) do nothing`)
sql(`${R} update profiles set onboarding_completed = true, home_venue_slug = '${C}', phone = '021 555 9999', skill_level = 'intermediate', skill_rating = 3.5 where email like 'rush%'`)
const login = async email => {
  const s = await (await fetch(`${API}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'pw12345678' }) })).json()
  const v = 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64url'), parts = v.match(/.{1,3180}/g)
  return { id: s.user.id, email, token: s.access_token, cookie: parts.length === 1 ? `sb-localhost-auth-token=${v}` : parts.map((x, i) => `sb-localhost-auth-token.${i}=${x}`).join('; ') }
}
const P = []; for (let i = 1; i <= N; i += 10) P.push(...await Promise.all(Array.from({ length: Math.min(10, N - i + 1) }, (_, k) => login(`rush${i + k}@test.nz`))))
const alice = await login(PEOPLE.alice.email), owner = await login(PEOPLE.owner.email)
const db = async (p, table, body) => { const r = await fetch(`${API}/rest/v1/${table}?select=*`, { method: 'POST', headers: { apikey: anon, authorization: `Bearer ${p.token}`, 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => null); return r.ok ? { row: j[0] } : { code: j?.code, message: j?.message, status: r.status } }
const times = []
const api = async (p, path, body) => { const t = Date.now(), r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { cookie: p.cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const txt = await r.text(); times.push({ path: path.split('?')[0], ms: Date.now() - t, s: r.status }); let j = {}; try { j = JSON.parse(txt) } catch {} return { s: r.status, ...j } }
const booking = (p, court, date, start, mins = 60) => { const [h, m] = start.split(':').map(Number), e = h * 60 + m + mins; return { user_id: p.id, court_id: court, date, start_time: `${start}:00`, end_time: `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}:00`, duration_minutes: mins, status: 'confirmed', price_nzd: 70 * mins / 60, discount_applied: 0, payment_method: 'card' } }
const clashes = () => Number(sql(`select count(*) from bookings a join bookings b on a.court_id = b.court_id and a.date = b.date and a.id < b.id and a.start_time < b.end_time and b.start_time < a.end_time where a.status <> 'cancelled' and b.status <> 'cancelled'`))
const lost = r => r.code === '23P01' || r.code === '23505'
const pay = async url => (await fetch(url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'card=4242424242424242' })).status

// 1. Everyone taps the same court at the same time.
{ const D = day(9), r = await Promise.all(P.map(p => db(p, 'bookings', booking(p, courts[0], D, '18:00'))))
  ok(`${N} players tap Court 1 at 6 pm at once: one gets it, the rest are told it has gone`, r.filter(x => x.row).length === 1 && r.filter(lost).length === N - 1, JSON.stringify(r.filter(x => !x.row && !lost(x)).slice(0, 3))) }
// 2. Everyone wants any court at 7 pm; the app tries each free one in turn. Then every winner pays, at once.
let winners = []
{ const D = day(9), got = await Promise.all(P.map(async p => { for (const c of courts) { const r = await db(p, 'bookings', booking(p, c, D, '19:00')); if (r.row) return { p, b: r.row }; if (!lost(r)) return { err: r } } return null }))
  winners = got.filter(x => x?.b); ok(`…any court at 7 pm: all ${courts.length} courts go, one each, nobody else`, winners.length === courts.length && !got.some(x => x?.err) && new Set(winners.map(w => w.b.court_id)).size === courts.length, JSON.stringify(got.filter(x => x?.err).slice(0, 2)))
  const co = await Promise.all(winners.flatMap(w => [0, 1].map(() => api(w.p, '/api/create-checkout', { bookingId: w.b.id, courtName: 'Court', date: D, time: '19:00' })))) // each taps Pay twice
  ok('…the payment page opens for every one of them', co.every(x => x.url), JSON.stringify(co.find(x => !x.url) ?? ''))
  const paid = await Promise.all(co.map(x => pay(x.url))); await new Promise(r => setTimeout(r, 2500))
  const rows = sql(`select b.id, coalesce(b.stripe_payment_id, '-') from bookings b where b.id in (${winners.map(w => `'${w.b.id}'`).join()})`).split('\n'), refunds = (await (await fetch('http://localhost:12111/test/refunds')).json()).length
  ok('…each is paid once, and anyone who paid twice got the second one back', rows.every(x => /pi_/.test(x)) && refunds === paid.filter(s => s === 303).length - courts.length, `${rows.join(' ')} · paid ${paid.join()} · refunds ${refunds}`) }
// 3. An evening's worth of overlapping lengths and start times.
{ const D = day(10), T = ['17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'], L = [60, 90, 120], jobs = []
  for (let i = 0; i < N * 4; i++) jobs.push([P[i % N], courts[i % courts.length], T[(i * 5) % T.length], L[(i * 7) % 3]])
  const r = await Promise.all(jobs.map(([p, c, t, m]) => db(p, 'bookings', booking(p, c, D, t, m))))
  ok(`${jobs.length} taps on mixed lengths and times: no two games overlap`, clashes() === 0 && r.every(x => x.row || lost(x)), `${clashes()} clashes ${JSON.stringify(r.filter(x => !x.row && !lost(x)).slice(0, 2))}`) }
// 4. The last two rackets.
{ sql(`${R} insert into club_hire (venue_slug, enabled, racket_price, racket_stock, balls_price) values ('${C}', true, 5, 4, 8) on conflict (venue_slug) do update set enabled = true, racket_price = 5, racket_stock = 4, balls_price = 8; delete from booking_hires`)
  const D = day(11), games = []; for (let i = 0; i < courts.length; i++) games.push({ p: P[i], b: (await db(P[i], 'bookings', booking(P[i], courts[i], D, '18:00'))).row })
  const r = await Promise.all(games.map(g => api(g.p, '/api/hire', { bookingId: g.b.id, rackets: 2, balls: 0 }))), held = Number(sql(`select coalesce(sum(rackets), 0) from booking_hires where status in ('pending', 'paid')`))
  ok(`Four games ask for 2 rackets each, 4 in stock, at once: never more than 4 are promised`, held <= 4 && r.filter(x => x.url).length >= 1, `${held} promised: ${r.map(x => x.s + (x.error ? ' ' + x.error.slice(0, 40) : '')).join(' | ')}`) }
// 5. The same wallet money, spent twice at once.
{ const p = P[20], D = day(12); sql(`${R} insert into gift_cards (code, venue_slug, amount_cents, buyer_id, buyer_name, to_name, to_email, status, paid_at, expires_on, redeemed_by, redeemed_at) values ('RUSHTEST1', '${C}', 10000, '${p.id}', 'Rush', 'Rush', 'rush21@test.nz', 'paid', now(), current_date + 365, '${p.id}', now())`)
  const bs = await Promise.all([0, 1, 2].map(i => db(p, 'bookings', booking(p, courts[i], D, '18:00'))))
  const r = await Promise.all(bs.map(x => api(p, '/api/create-checkout', { bookingId: x.row.id, courtName: 'Court', date: D, time: '18:00', useGift: true })))
  const used = Number(sql(`select coalesce(sum(u.amount_cents), 0) from gift_card_uses u join gift_cards g on g.id = u.gift_card_id where g.code = 'RUSHTEST1' and u.status in ('held', 'used')`))
  ok('$100 in the wallet, three $70 bookings paid at once: never more than $100 is spent', used <= 10000 && used >= 7000 && r.every(x => x.url), `${used} ${JSON.stringify(r.map(x => x.error ?? x.s))}`) }
// 6. The last spot in a tournament.
for (const [price, label] of [[0, 'free'], [2000, 'paid']]) {
  const t = await api(owner, '/api/tournaments', { name: `Rush ${label}`, format: 'americano', venueSlug: C, date: day(14), courtIds: ['tak-1', 'tak-2'], pointsToWin: 24, totalRounds: 3, settings: { live: true }, guestNames: ['Dan Kay', 'Eve West'], signup: { signupOpen: true, entryDollars: String(price / 100), maxPlayers: '8', refundHours: 24, waitlist: true }, startTime: '18:00' })
  const r = await Promise.all(P.slice(0, 30).map(p => api(p, '/api/tournaments/entry', { tournamentId: t.id, action: 'join' })))
  const inn = Number(sql(`select count(*) from tournament_entries where tournament_id = '${t.id}' and status in ('paid', 'paying')`)), wait = Number(sql(`select count(*) from tournament_entries where tournament_id = '${t.id}' and status = 'waiting'`))
  ok(`30 players join a ${label} tournament with 6 spots left, at once: never more than 6 get in`, t.id && inn <= 6, `${inn} in, ${wait} waiting, ${r.filter(x => x.error).map(x => x.error).slice(0, 2).join()}`)
  ok(`…and no spot is left empty while people wait`, inn === 6 && wait === 24, `${inn} in, ${wait} waiting`) }
// 7. The last spot in someone's game, from the link.
{ const D = day(13), b = (await db(alice, 'bookings', booking(alice, courts[0], D, '18:00'))).row; sql(`${R} update bookings set stripe_payment_id = 'pi_rush' where id = '${b.id}'`)
  const inv = await api(alice, '/api/invites/create', { bookingId: b.id, count: 1, totalSeats: 4 }), tok = sql(`select invite_token from booking_splits where booking_id = '${b.id}' and invite_token is not null limit 1`)
  const r = await Promise.all(P.slice(0, 30).map(p => api(p, '/api/invites/pay', { token: tok })))
  ok('30 friends tap the link for one spot: one gets the payment page', r.filter(x => x.url || x.joined).length === 1, `${r.filter(x => x.url || x.joined).length} · ${JSON.stringify(r[0]).slice(0, 120)} · ${JSON.stringify(inv).slice(0, 80)}`) }
// 8. Everyone opens the app at once.
times.length = 0
{ await Promise.all(P.map(async (p, i) => { for (const path of ['/home', '/book', '/mybookings', '/find-a-game']) { await new Promise(r => setTimeout(r, (i * 137) % 900)); const r = await api(p, path); if (r.s >= 400) console.log('PAGE', path, r.s) } }))
  const bad = times.filter(t => t.s >= 400).length; ok(`${N} players open Home, Book, My bookings and Play together: every page loads`, bad === 0, `${bad} failed`)
  for (const path of ['/home', '/book', '/mybookings', '/find-a-game']) { const l = times.filter(t => t.path === path).map(t => t.ms).sort((a, b) => a - b); console.log(`   ${path}: middle ${l[l.length >> 1]} ms, slowest ${l.at(-1)} ms`) } }
ok('At the end of the night: no two games overlap anywhere', clashes() === 0, String(clashes()))
sql(`${R} delete from bookings where user_id in (select id from auth.users where email like 'rush%'); delete from bookings where stripe_payment_id = 'pi_rush'; delete from tournaments where name like 'Rush %'; delete from gift_cards where code = 'RUSHTEST1'; delete from booking_hires; delete from booking_splits s where not exists (select 1 from bookings b where b.id = s.booking_id); delete from tournament_entries e where not exists (select 1 from tournaments t where t.id = e.tournament_id); delete from tournament_players e where not exists (select 1 from tournaments t where t.id = e.tournament_id); delete from club_hire where venue_slug = '${C}'; delete from profiles where email like 'rush%'; delete from auth.users where email like 'rush%'`)
await done()
