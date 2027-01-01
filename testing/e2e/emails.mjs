// The emails players and clubs get, sent for real into the test outbox (EMAIL_OUTBOX_DIR) and checked: booking
// confirmed, a game invite (share to pay), the 2-hour reminder, a club team invite and a fee change notice. Each is the
// new light design with the company line, and a picture of each is saved for a person to look at.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'; import crypto from 'node:crypto'
import { chromium, open, ok, done, PEOPLE, BASE } from './kit.mjs'

const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const OUT = '/tmp/padelmate-outbox', SHOTS = process.env.EMAIL_SHOTS ?? '/tmp/padelmate-email-shots'
const V = 'auckland-takapuna'
const court = sql(`select id from courts where venue_slug = '${V}' and name = 'Court 2' limit 1`)
const mail = (to, re) => fs.existsSync(OUT) ? fs.readdirSync(OUT).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(`${OUT}/${f}`, 'utf8'))).find(m => [].concat(m.to).includes(to) && re.test(m.subject)) : null
const cron = path => fetch(`${BASE}${path}`, { headers: { authorization: 'Bearer cron_test_padelmate' } }).then(r => r.status)
const clean = () => {
  sql(`delete from bookings where notes = 'emails-test'`)
  sql(`delete from team_invites where email like '%@emails.test'`)
  sql(`delete from club_fee_changes where venue_slug = '${V}'`)
  sql(`delete from notifications where split_part(type, ':', 1) in ('fee_change', 'split_reminder') and user_id in ('${PEOPLE.ben.id}', '${PEOPLE.cara.id}')`)
}
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(SHOTS, { recursive: true }); clean()
const hadAccount = sql(`select fee_percent || '|' || fee_fixed from club_stripe_accounts where venue_slug = '${V}'`)
const benWas = sql(`select role || '|' || coalesce(managed_venue_slug, '') from profiles where id = '${PEOPLE.ben.id}'`).split('|')
const browser = await chromium.launch()
const shot = async (name, m) => {
  if (!m) return
  const p = await browser.newPage({ viewport: { width: 600, height: 900 }, deviceScaleFactor: 2 })
  await p.setContent(m.html); await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); await p.close()
}
const common = (m, name) => {
  ok(`${name}: new light design`, !!m && /#F1F3F6/i.test(m.html) && !/#262B31/i.test(m.html))
  ok(`${name}: says who runs PadelTech`, !!m && /Forge Ripple Holdings Limited/.test(m.html))
}
try {
  // 1. Booking confirmed (the card payment message Stripe sends)
  const bk = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.alice.id}', '${court}', current_date + 5, '08:00', '09:30', 90, 'confirmed', 64, 'card', 'emails-test') returning id`))
  const event = JSON.stringify({ id: `evt_emails_${Date.now()}`, object: 'event', type: 'checkout.session.completed', data: { object: {
    id: `cs_emails_${Date.now()}`, object: 'checkout.session', amount_total: 6400, currency: 'nzd', payment_status: 'paid', status: 'complete', payment_intent: `pi_emails_${Date.now()}`,
    metadata: { bookingId: bk, userId: PEOPLE.alice.id } } } })
  const t = Math.floor(Date.now() / 1000), sig = crypto.createHmac('sha256', 'whsec_test_padelmate').update(`${t}.${event}`).digest('hex')
  const wh = await fetch(`${BASE}/api/stripe-webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, body: event })
  const m1 = mail(PEOPLE.alice.email, /You're booked/)
  ok('booking confirmed email is sent', wh.status === 200 && !!m1, `${wh.status}`)
  ok('…with the game ticket and what was paid', !!m1 && /You're on court/.test(m1.html) && /Pacific Padel Takapuna/.test(m1.html) && /You paid/.test(m1.html) && /See your booking/.test(m1.html))
  common(m1, 'booking confirmed'); await shot('1-booking-confirmed', m1)
  ok('The game ticket is the app\'s blue, never black, in normal letters', !!m1 && /background-color:#2A5FC0/i.test(m1.html) && !/background[^;]*#0F151C/i.test(m1.html) && !/text-transform:uppercase/.test(m1.html))
  ok('…they paid the whole court: $64.00, and nothing about a share', !!m1 && /\$64\.00/.test(m1.html) && !/your share/i.test(m1.html))

  // 1b. Booked and split with one friend: the card paid half, so the email says half, never the whole court's price.
  const half = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
    values ('${PEOPLE.ben.id}', '${court}', current_date + 6, '08:00', '09:30', 90, 'confirmed', 120, 'card', 'emails-test') returning id`))
  sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${half}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}', 60, 'pending')`)
  const ev2 = JSON.stringify({ id: `evt_half_${Date.now()}`, object: 'event', type: 'checkout.session.completed', data: { object: {
    id: `cs_half_${Date.now()}`, object: 'checkout.session', amount_total: 6000, currency: 'nzd', payment_status: 'paid', status: 'complete', payment_intent: `pi_half_${Date.now()}`,
    metadata: { bookingId: half, userId: PEOPLE.ben.id, splitCount: '2' } } } })
  const t2 = Math.floor(Date.now() / 1000), sig2 = crypto.createHmac('sha256', 'whsec_test_padelmate').update(`${t2}.${ev2}`).digest('hex')
  await fetch(`${BASE}/api/stripe-webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t2},v1=${sig2}` }, body: ev2 })
  const mh = mail(PEOPLE.ben.email, /You're booked/), said = (mh?.html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  ok('Split with a friend: the email says $60.00 paid, their share of $120.00', /You paid Your share of \$120\.00 \$60\.00/.test(said), said.slice(0, 400))

  // 2. Game invite: Ben booked, Cara owes a share
  const game = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes)
    values ('${PEOPLE.ben.id}', '${court}', current_date + 3, '18:00', '19:30', 90, 'confirmed', 64, 'card', 'pi_emails_test', 'emails-test') returning id`))
  sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status, created_at) values ('${game}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}', 16, 'pending', now() - interval '15 minutes')`)
  const c2 = await cron('/api/cron/split-reminders')
  const m2 = mail(PEOPLE.cara.email, /invited you to padel/)
  ok('game invite email is sent', c2 === 200 && !!m2, String(c2))
  ok('…with her share to pay and a big pay button', !!m2 && /wants you on court/.test(m2.html) && /\$16\.00 and I'm in/.test(m2.html) && /can't make it/.test(m2.html))
  common(m2, 'game invite'); await shot('2-game-invite', m2)

  // 3. The 2-hour reminder
  const when = sql(`select to_char((now() at time zone 'Pacific/Auckland') + interval '2 hours', 'YYYY-MM-DD|HH24:MI')`).split('|')
  const soon = pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes)
    values ('${PEOPLE.ben.id}', '${court}', '${when[0]}', '${when[1]}', case when '${when[1]}'::time > '22:58' then '23:59'::time else ('${when[1]}'::time + interval '1 hour')::time end, 60, 'confirmed', 40, 'card', 'pi_soon', 'emails-test') returning id`))
  sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${soon}', '${PEOPLE.ben.id}', '${PEOPLE.cara.id}', 20, 'paid')`)
  const c3 = await cron('/api/cron/booking-reminders')
  const m3 = mail(PEOPLE.ben.email, /In 2 hours/)
  ok('2-hour reminder email is sent', c3 === 200 && !!m3, String(c3))
  ok('…with the players, who has paid, and directions', !!m3 && /Game on/.test(m3.html) && /Everyone's paid/.test(m3.html) && /Get directions/.test(m3.html))
  common(m3, 'reminder'); await shot('3-reminder', m3)

  // 4. Club team invite
  const o = await open(browser, 'owner')
  const inv = await o.page.evaluate(async v => (await fetch('/api/admin/team/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'sam@emails.test', role: 'staff', scope: { kind: 'club', venueSlug: v } }) })).status, V)
  const m4 = mail('sam@emails.test', /invited you to manage a club/)
  ok('team invite email is sent', inv === 200 && !!m4, String(inv))
  ok('…with the role, the club and their first jobs', !!m4 && /Welcome to the team/.test(m4.html) && /Your first jobs/.test(m4.html) && /Set my password/.test(m4.html) && /expires in 7 days/.test(m4.html))
  common(m4, 'team invite'); await shot('4-team-invite', m4)

  // 5. Fee change notice to the club's owner (Ben owns Takapuna for this)
  if (!hadAccount) sql(`insert into club_stripe_accounts (venue_slug, stripe_account_id, fee_percent, fee_fixed) values ('${V}', 'acct_emailstest', 3, 0)`)
  else sql(`update club_stripe_accounts set fee_percent = 3, fee_fixed = 0 where venue_slug = '${V}'`)
  sql(`update profiles set role = 'admin', managed_venue_slug = '${V}' where id = '${PEOPLE.ben.id}'`)
  const day = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + 31, 'YYYY-MM-DD')`)
  const fee = await o.page.evaluate(async ([v, d]) => (await fetch('/api/platform/club-fees', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: v, percent: '3.5', startsOn: d }) })).status, [V, day])
  const m5 = mail(PEOPLE.ben.email, /fee/i)
  ok('fee change email is sent to the owner', fee === 200 && !!m5, String(fee))
  ok('…with now and new side by side, and an $80 example', !!m5 && />Now</.test(m5.html) && /3\.5%/.test(m5.html) && /On an \$80 booking/.test(m5.html) && /\$2\.80 \(was \$2\.40\)/.test(m5.html))
  common(m5, 'fee notice'); await shot('5-fee-notice', m5)
  await o.ctx.close()
} finally {
  clean()
  if (!hadAccount) sql(`delete from club_stripe_accounts where venue_slug = '${V}' and stripe_account_id = 'acct_emailstest'`)
  else { const [p, f] = hadAccount.split('|'); sql(`update club_stripe_accounts set fee_percent = ${p}, fee_fixed = ${f} where venue_slug = '${V}'`) }
  sql(`update profiles set role = '${benWas[0]}', managed_venue_slug = ${benWas[1] ? `'${benWas[1]}'` : 'null'} where id = '${PEOPLE.ben.id}'`)
}
await done(browser)
