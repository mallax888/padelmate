// Text reminders (test mode: texts are recorded, never sent). The club's Remind button texts the friend who owes a
// share, at most once every 12 hours; the automatic last call before the game texts too; every text has a Stop texts
// link that works without logging in; no mobile or stopped means no text.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, BASE } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const ALICE = 'a0000000-0000-0000-0000-000000000003', BEN = 'a0000000-0000-0000-0000-000000000004'
const NZ = "(now() at time zone 'Pacific/Auckland')"
const court = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name offset 1 limit 1`)

// A game tomorrow that Alice booked; Ben owes a share of it.
sql(`set session_replication_role = replica; delete from bookings where notes = 'texts test'; delete from sms_log;
  update profiles set phone = '+64211234567', sms_reminders = true where id = '${BEN}'`)
const share = sql(`set session_replication_role = replica;
  with b as (insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, stripe_payment_id, notes)
    values ('${ALICE}', '${court}', (${NZ})::date + 1, '06:00', '07:00', 60, 'confirmed', 80, 'card', 'pi_texts_test', 'texts test') returning id)
  insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) select id, '${ALICE}', '${BEN}', 20, 'pending' from b returning id`).match(/[0-9a-f-]{36}/)[0]

const b = await chromium.launch()
const o = await open(b, 'owner'); const p = o.page
await visit(p, '/admin/money')
const remind = () => p.evaluate(async id => (await (await fetch('/api/admin/remind-shares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })).json()), share)

const r1 = await remind()
ok('Remind texts the friend who owes', r1.texted === 'test', JSON.stringify(r1))
const text = sql(`select provider_id from sms_log where kind = 'share-remind' and ref_id = '${share}'`)
ok('The text: who, how much, where, when, a pay link and a stop link', /^PadelTech: Hi Ben, your \$20(\.00)? share for Court \d at Pacific Padel Takapuna, \w{3} 6am is still to pay\. Pay here: http\S+\/mybookings\?open=owed Stop texts: http\S+\/texts\?u=/.test(text), text)
ok('Kept to plain letters, two parts at most', Number(sql(`select segments from sms_log where ref_id = '${share}'`)) <= 2 && !/[^\x20-\x7e]/.test(text))
const r2 = await remind()
ok('Pressing Remind again soon: the app reminder goes, no second text', r2.ok && r2.texted === 'recent' && sql(`select count(*) from sms_log where ref_id = '${share}'`) === '1', JSON.stringify(r2))

// The stop link, from the text, without logging in
const stop = text.match(/Stop texts: (\S+)/)[1].replace(/^https?:\/\/[^/]+/, '')
const anon = await b.newContext(); const ap = await anon.newPage()
await ap.goto(BASE + stop)
ok('Stop texts opens without logging in, and asks first', /Reminder texts to/.test(await ap.locator('[data-testid=texts-page]').innerText()) && sql(`select sms_reminders from profiles where id = '${BEN}'`) === 't')
await ap.locator('[data-testid=texts-toggle]').click(); await ap.waitForSelector('[data-testid=texts-done]')
ok('One tap stops them', sql(`select sms_reminders from profiles where id = '${BEN}'`) === 'f')
sql(`delete from sms_log`)
ok('Stopped: Remind sends no text', (await remind()).texted === 'stopped')
await ap.locator('[data-testid=texts-toggle]').click(); await ap.waitForTimeout(800)
ok('And can start them again', sql(`select sms_reminders from profiles where id = '${BEN}'`) === 't')
await ap.goto(BASE + stop.replace(/s=\w+/, 's=000000000000'))
ok('A made-up link does nothing', /not valid/.test(await ap.locator('[data-testid=texts-page]').innerText()))
sql(`update profiles set phone = null where id = '${BEN}'; delete from sms_log`)
ok('No mobile: no text', (await remind()).texted === 'no-mobile')

// The automatic last call (game within 14 hours, two nudges already gone)
const soon = sql(`select to_char(${NZ} + interval '3 hours', 'YYYY-MM-DD|HH24')`).split('|')
if (Number(soon[1]) <= 21) {
  sql(`update profiles set phone = '+64211234567' where id = '${BEN}'; set session_replication_role = replica;
    update bookings set date = '${soon[0]}', start_time = '${soon[1]}:00', end_time = '${Number(soon[1]) + 1}:00' where notes = 'texts test';
    update booking_splits set created_at = now() - interval '3 days', reminder_count = 2, reminder_sent_at = now() - interval '7 hours' where id = '${share}'`)
  const res = await fetch(`${BASE}/api/cron/split-reminders`, { headers: { authorization: 'Bearer cron_test_padelmate' } })
  ok('Last call goes by text too', res.ok && /^PadelTech: Hi Ben, last call: your \$20/.test(sql(`select provider_id from sms_log where kind = 'share-last-call' and ref_id = '${share}'`)), String(res.status))
} else ok('Last call goes by text too (skipped: too late in the day to place a game 3 hours ahead)', true)

sql(`set session_replication_role = replica; delete from bookings where notes = 'texts test'; delete from sms_log; update profiles set phone = null where id = '${BEN}'`)
await done(b)
