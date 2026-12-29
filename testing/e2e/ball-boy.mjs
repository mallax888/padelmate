// Ball Boy behind the screens: the same thing told twice is one job, who hears, who may see what, and nobody else's business.
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', { owner, desk, alice, ben, cara } = PEOPLE
const wipe = () => sql(`delete from ball_boy_jobs; delete from notifications where type like 'ball_boy%'`)
const [c1, c2] = sql(`select id from courts where venue_slug = '${C}' and is_active order by name limit 2`).split('\n'), other = sql(`select id from courts where venue_slug <> '${C}' limit 1`)
const bell = who => Number(sql(`select count(*) from notifications where type like 'ball_boy%' and user_id = '${who.id}'`))
const status = id => sql(`select status from ball_boy_jobs where id = '${id}'`), jobs = () => Number(sql('select count(*) from ball_boy_jobs'))
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z'
// The test investor covers every club; put them on this club's own team, as a real one is.
const had = sql(`select count(*) from club_access where user_id = '${owner.id}' and venue_slug = '${C}'`) === '1'; if (!had) sql(`insert into club_access (user_id, venue_slug) values ('${owner.id}', '${C}')`)
const b = await chromium.launch()
const call = (p, u, x) => p.evaluate(async ([v, y]) => { const r = await fetch(v, y ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(y) } : undefined); const t = await r.text(); let d = {}; try { d = JSON.parse(t) } catch {} return { status: r.status, type: r.headers.get('content-type'), ...d } }, [u, x])
wipe()
try {
  const S = Object.fromEntries(await Promise.all(['owner', 'desk', 'alice', 'ben', 'cara'].map(async w => [w, (await open(b, w)).page])))
  const tell = (w, x) => call(S[w], '/api/ball-boy', { venueSlug: C, ...x }), club = (w, x) => call(S[w], '/api/admin/ball-boy', x), look = (w, id) => call(S[w], `/api/admin/ball-boy?job=${id}`)
  const out = (await open(b, null)).page; await out.goto(BASE + '/contact')
  ok('Signed out: every door is shut', (await call(out, '/api/ball-boy', { kind: 'idea', body: 'hello' })).status === 401 && (await call(out, '/api/admin/ball-boy', { act: 'take' })).status === 401 && (await call(out, `/api/ball-boy/photo/${c1}`)).status === 401)

  // ── One net, three people, one job ──
  const net = { kind: 'fix', what: 'net', courtId: c2 }
  let r = await tell('alice', { ...net, body: 'Loose on the left', photo: JPEG }); const id = r.id
  ok('Alice says the net is loose', r.status === 200 && r.joined === false && sql(`select title from ball_boy_jobs where id = '${id}'`).startsWith('Net, '), JSON.stringify(r))
  ok('…the manager and the investor hear, Alice doesn’t', bell(desk) === 1 && bell(owner) === 1 && bell(alice) === 0, `${bell(desk)} ${bell(owner)} ${bell(alice)}`)
  const both = await Promise.all([tell('ben', net), tell('cara', { ...net, body: 'secret from cara' })])
  ok('Ben and Cara at the same moment: added to the same job', both.every(x => x.id === id && x.joined) && jobs() === 1, JSON.stringify(both))
  ok('…and the club isn’t told again', bell(desk) === 1)
  r = await Promise.all([tell('ben', { kind: 'fix', what: 'lights', courtId: c1 }), tell('cara', { kind: 'fix', what: 'lights', courtId: c1 })])
  ok('Two people first with the same news in the same second: still one job', r[0].id === r[1].id && jobs() === 2, JSON.stringify(r))
  const before = bell(desk); await tell('alice', { kind: 'fix', what: 'lights', courtId: c1, urgent: true })
  ok('Now people can’t play: the club is told again', bell(desk) === before + 1 && /can.t play/.test(sql(`select message from notifications where user_id = '${desk.id}' and type like 'ball_boy%' order by created_at desc limit 1`)))

  // ── Seen, on it, sorted ──
  r = await look('desk', id); ok('The manager opens it: seen, with everyone who told us and all their words', r.job?.status === 'seen' && r.job.tellers === 3 && r.job.people.length === 3 && r.job.notes.some(n => n.body === 'secret from cara'), JSON.stringify(r).slice(0, 300))
  ok('A player can’t open the club’s side', (await look('ben', id)).status === 401 && (await club('ben', { job: id, act: 'sorted' })).status === 401 && status(id) === 'seen')
  const two = await Promise.all([club('desk', { job: id, act: 'take', reply: 'New strap coming' }), club('owner', { job: id, act: 'take' })])
  ok('Two people say “I’ve got it” at once: one gets it', two.filter(x => x.status === 200).length === 1 && two.some(x => x.status === 409) && status(id) === 'on_it', JSON.stringify(two))
  ok('…all three who told us hear', [alice, ben, cara].every(p => bell(p) === 1), [alice, ben, cara].map(bell).join())
  const page = async (w, u) => { await S[w].goto(BASE + u, { waitUntil: 'networkidle' }); return S[w].evaluate(() => document.querySelector('main').innerText) }
  let t = await page('ben', `/ball-boy/${id}`)
  ok('Ben’s page: who has it, and that others said so, but not what Cara wrote', /on it/.test(t) && /2 others told us/.test(t) && !/secret from cara/.test(t) && !(await S.ben.content()).includes('secret from cara'), t.slice(0, 300))
  r = await club('desk', { job: id, act: 'sorted', reply: 'All fixed' }); t = await page('alice', `/ball-boy/${id}`)
  ok('Sorted: Alice sees it, and what the club said', r.status === 200 && /Sorted/.test(t) && /All fixed/.test(t) && (await club('desk', { job: id, act: 'sorted' })).status === 409)
  r = await tell('ben', net); ok('The net goes again next week: a new job', r.joined === false && r.id !== id)
  r = await call(S.alice, '/api/ball-boy', { jobId: id, body: 'Still loose' })
  ok('Alice says it’s not sorted while Ben’s is open: she joins his, nothing breaks', r.status === 200 && r.id !== id && status(id) === 'sorted', JSON.stringify(r))
  await club('desk', { job: r.id, act: 'sorted' }); r = await call(S.alice, '/api/ball-boy', { jobId: id, body: 'Loose again' })
  ok('…and with nothing open, hers opens again', r.id === id && status(id) === 'new')

  // ── Photos ──
  const note = sql(`select n.id from ball_boy_notes n join ball_boy_photos p on p.note_id = n.id limit 1`), pic = w => call(S[w], `/api/ball-boy/photo/${note}`)
  const [pa, pb, pd] = await Promise.all(['alice', 'ben', 'desk'].map(pic)); ok('Alice’s photo: she and the club can see it, Ben can’t', pa.status === 200 && pa.type === 'image/jpeg' && pd.status === 200 && pb.status === 404, `${pa.status} ${pb.status} ${pd.status}`)
  const shared = await tell('ben', { kind: 'fix', what: 'glass', courtId: c2 }); await tell('alice', { kind: 'fix', what: 'glass', courtId: c2 }); r = await club('desk', { job: shared.id, act: 'reply', photo: JPEG })
  const back = sql(`select id from ball_boy_notes where job_id = '${shared.id}' and from_club`), seen = await Promise.all(['ben', 'alice', 'desk', 'cara'].map(w => call(S[w], `/api/ball-boy/photo/${back}`)))
  ok('The club sends a photo back: both who told us see it, nobody else', r.status === 200 && seen.map(x => x.status).join() === '200,200,200,404', JSON.stringify([r, seen.map(x => x.status)]))
  ok('…only a real photo, and never an empty message', (await club('desk', { job: shared.id, act: 'reply', photo: 'nope' })).status === 400 && (await club('desk', { job: shared.id, act: 'reply' })).status === 400)
  ok('Something that isn’t a photo is refused', (await tell('ben', { kind: 'lost', what: 'lost', body: 'a hat', photo: 'data:image/svg+xml;base64,PHN2Zz4=' })).status === 400)

  // ── Just for the investor ──
  const [d0, o0] = [bell(desk), bell(owner)]; r = await tell('ben', { kind: 'player', body: 'Someone was rude to me' })
  ok('About another player: the investor hears, the manager doesn’t', bell(owner) === o0 + 1 && bell(desk) === d0)
  ok('…the alert and the list never quote it', !sql(`select string_agg(message, ' ') from notifications where type like 'ball_boy%'`).includes('rude') && sql(`select title from ball_boy_jobs where id = '${r.id}'`) === 'About another player')
  ok('…the manager can’t open it, even with the address', (await look('desk', r.id)).status === 404 && (await club('desk', { job: r.id, act: 'sorted' })).status === 404 && (await look('owner', r.id)).job?.kind === 'player')
  t = await page('desk', `/admin/ball-boy?venue=${C}`); const o = await page('owner', `/admin/ball-boy?venue=${C}`)
  ok('…and it’s on the investor’s list, not the manager’s', !/About another player/i.test(t) && /About another player/i.test(o))

  // ── Money: what the app already knows, amounts for investors only ──
  sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes) values ('${ben.id}', '${c1}', current_date - 3, '10:00', '11:30', 90, 'confirmed', 77, 'card', 'pi_bb', 'ball-boy-test')`)
  const g = sql(`select id from bookings where notes = 'ball-boy-test'`); r = await tell('ben', { kind: 'money', what: 'charged', bookingId: g, body: 'Did I pay twice?' })
  const [fd, fo] = [await look('desk', r.id), await look('owner', r.id)]
  // Everything the manager is sent, less ids and times: those are random and can have a 77 in them.
  const plain = x => JSON.stringify(x).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'id').replace(/\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-][\d:]+)?/g, 'time').replace(/"[a-z_]*at":\d{10,13}/gi, 'time')
  ok('Ben’s money question comes with the facts', /one card payment/.test(fo.job.facts.join()) && /77/.test(fo.job.facts.join()), JSON.stringify(fo.job?.facts))
  ok('…the manager sees them without the amount', /one card payment/.test(fd.job.facts.join()) && !/77/.test(plain(fd)), plain(fd).slice(0, 600))
  ok('Nobody can ask about someone else’s game, or a court at another club', (await tell('cara', { kind: 'money', what: 'refund', bookingId: g, body: 'hello' })).status === 400 && (await tell('cara', { kind: 'fix', what: 'net', courtId: other })).status === 400)
  ok('An unknown club is refused', (await tell('cara', { venueSlug: 'nope', kind: 'idea', body: 'hello' })).status === 400)

  // ── A club asking PadelTech ──
  r = await tell('desk', { kind: 'else', body: 'How do I add a court?', toPadelTech: true })
  ok('A manager can ask PadelTech', sql(`select scope from ball_boy_jobs where id = '${r.id}'`) === 'padeltech'); const asked = r.id
  r = await tell('cara', { kind: 'else', body: 'hello PadelTech', toPadelTech: true }); ok('…a player’s always goes to their club', sql(`select scope from ball_boy_jobs where id = '${r.id}'`) === 'club')
  t = await page('desk', `/admin/ball-boy?venue=${C}`); ok('…and it isn’t on the club’s own list', !/add a court/.test(t) && !(await club('desk', { job: asked, act: 'sorted' })).ok)

  // ── Too much ──
  const many = []; for (let i = 0; i < 13; i++) many.push((await tell('cara', { kind: 'idea', body: `idea ${i}` })).status)
  ok('Somebody can’t flood the club', many.includes(429) && many[0] === 200, many.join())

  // ── Once a day, old photos go ──
  sql(`update ball_boy_jobs set status = 'sorted', sorted_at = now() - interval '31 days' where id = '${id}'`)
  const secret = process.env.CRON_SECRET ?? (await import('node:fs')).readFileSync('.env.local', 'utf8').match(/^CRON_SECRET=(.*)$/m)?.[1]
  const cron = await fetch(`${BASE}/api/cron/expire-memberships`, { headers: { authorization: `Bearer ${secret}` } })
  ok('Photos go 30 days after it’s sorted; the words stay, and so does a photo on one still open', cron.status === 200 && sql(`select count(*) from ball_boy_photos p join ball_boy_notes n on n.id = p.note_id where n.job_id = '${id}'`) === '0' && sql('select count(*) from ball_boy_photos') === '1' && Number(sql(`select count(*) from ball_boy_notes where job_id = '${id}'`)) > 0, `${cron.status} ${sql('select count(*) from ball_boy_photos')}`)
} finally { wipe(); if (!had) sql(`delete from club_access where user_id = '${owner.id}' and venue_slug = '${C}'`); sql(`set session_replication_role = replica; delete from bookings where notes = 'ball-boy-test'`) }
await done(b)
