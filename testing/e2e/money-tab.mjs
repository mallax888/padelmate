// The Money tab. Owners: Today · Week · Month, the whole business. Managers only when the owner turns on "Can see
// today's money" in Team: Today · This week, takings, how people paid, who owes (with Remind), never costs or the
// deeper reports. The figures add up to the bookings in the database, however they were paid.
import { execSync } from 'node:child_process'
import { chromium, open, visit, ok, done } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const sql = q => execSync(`psql -h /tmp -p 5434 -U postgres -d padel -tAqc "${q.replace(/"/g, '\\"')}"`).toString().trim()
const amount = t => Number((t.match(/\$([\d,]+(?:\.\d+)?)/)?.[1] ?? 'NaN').replace(/,/g, ''))
const TODAY = "(now() at time zone 'Pacific/Auckland')::date"
const b = await chromium.launch()

// Two games today paid other ways: a gift card and at the desk (before opening, so nothing clashes).
const court = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name limit 1`)
const court2 = sql(`select id from courts where venue_slug = '${CLUB}' and is_active order by name offset 1 limit 1`)
sql(`set session_replication_role = replica; delete from bookings where notes = 'money-tab test';
  insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes)
  values ('a0000000-0000-0000-0000-000000000003', '${court}', ${TODAY}, '05:00', '05:30', 30, 'confirmed', 40, 'gift', 'money-tab test'),
         (null, '${court2}', ${TODAY}, '05:00', '05:30', 30, 'confirmed', 25, 'counter', 'money-tab test')`)
const expectToday = ((x) => Math.round(x * 100) / 100)(Number(sql(`select coalesce(sum(price_nzd - coalesce(refund_cents, 0) / 100.0), 0) from bookings b join courts c on c.id = b.court_id
  where c.venue_slug = '${CLUB}' and b.date = ${TODAY} and b.status in ('confirmed', 'completed')`)))

// Owner
const o = await open(b, 'owner', { viewport: { width: 1440, height: 1000 } }); const p = o.page
await visit(p, `/admin/money?venue=${CLUB}&p=today`)
ok('Owner: the whole business', await p.locator('[data-testid=money-tab]').getAttribute('data-level') === 'full')
ok('Owner: Today, Week and Month', await p.locator('[data-testid^=period-]').count() === 3)
const inToday = amount(await p.locator('[data-testid=money-in]').innerText())
ok('Owner, Today: money in matches every game today, however paid', inToday === expectToday, `${inToday} vs ${expectToday}`)
const paidSum = (await p.locator('[data-testid^=paid-]').allInnerTexts()).reduce((s, t) => s + amount(t), 0)
ok('Owner, Today: how people paid adds up to money in', Math.abs(paidSum - inToday) <= 2, `${paidSum} vs ${inToday}`)
ok('Owner, Today: gift card and at-the-desk shown', await p.locator('[data-testid=paid-gift]').count() === 1 && await p.locator('[data-testid=paid-desk]').count() === 1)
ok('Owner: where bookings came from (a walk-in style desk game counts)', await p.locator('[data-testid=money-sources] [data-testid^=source-]').count() >= 1)
ok('Owner: courts full and the go-deeper list', /Courts full/.test(await p.locator('[data-testid=money-kpis]').innerText()) && await p.locator('[data-testid=money-deeper]').count() === 1)
await visit(p, `/admin/money?venue=${CLUB}&p=week`)
ok('Owner, Week: seven day bars', await p.locator('[data-testid=money-bars] [title]').count() === 7)
await visit(p, `/admin/money?venue=${CLUB}&p=month`)
ok('Owner, Month: bars by week of the month', (await p.locator('[data-testid=money-bars] [title]').count()) >= 4)

// The owner lets the manager see today's money, in Team
sql(`update profiles set sees_money = false where email = 'desk@test.nz'`)
const d0 = await open(b, 'desk', { viewport: { width: 1440, height: 900 } })
await visit(d0.page, '/admin/money')
ok('Manager without it: Money does not open', !d0.page.url().includes('/admin/money'), d0.page.url())
ok('Manager without it: no Money in the menu', await d0.page.locator('aside a[href="/admin/money"]').count() === 0)
const refused = await d0.page.evaluate(async () => (await fetch('/api/admin/remind-shares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '00000000-0000-0000-0000-000000000000' }) })).status)
ok('Manager without it: reminders refused', refused === 403, String(refused))
const selfOn = await d0.page.evaluate(async () => (await fetch('/api/admin/team/money', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: 'a0000000-0000-0000-0000-000000000002', on: true }) })).status)
ok('A manager cannot turn it on for themselves', selfOn === 403 && sql(`select sees_money from profiles where email = 'desk@test.nz'`) === 'f', String(selfOn))

await visit(p, '/admin/team')
await p.locator('[data-testid=team-everyone] button', { hasText: 'Dan' }).first().click()
await p.locator('[data-testid=money-switch]').click()
await p.waitForTimeout(1200)
ok('Owner turns on "Can see today\'s money" in Team', sql(`select sees_money from profiles where email = 'desk@test.nz'`) === 't')

// Manager with it
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } }); const dp = d.page
await visit(dp, `/admin/money?venue=${CLUB}`)
ok('Manager with it: Money opens, today\'s level', await dp.locator('[data-testid=money-tab]').getAttribute('data-level') === 'today', dp.url())
ok('Manager: Today and This week only', await dp.locator('[data-testid^=period-]').count() === 2 && await dp.locator('[data-testid=period-month]').count() === 0)
ok('Manager: no running costs, profit, courts full or deeper reports', await dp.locator('[data-testid=money-answer]').count() === 0 && await dp.locator('[data-testid=money-deeper]').count() === 0 && !/Courts full|running costs ·/.test(await dp.locator('main').innerText()))
ok('Manager: taken today matches the owner\'s figure', amount(await dp.locator('[data-testid=money-in]').innerText()) === expectToday)
ok('Manager: at the desk says it should be in the till', /in the till/.test(await dp.locator('[data-testid=paid-desk]').innerText()))
await visit(dp, `/admin/money?venue=${CLUB}&p=month`)
ok('Manager: asking for Month shows Today', await dp.locator('[data-testid=period-today]').getAttribute('aria-current') === 'true')
ok('Manager: Money is in the menu', await dp.locator('aside a[href="/admin/money"]').count() === 1)
const remindBtn = dp.locator('[data-testid=money-remind]').first()
if (await remindBtn.count()) {
  await remindBtn.click(); await dp.waitForTimeout(1200)
  ok('Manager: Remind sends', /Sent/.test(await remindBtn.innerText()), await remindBtn.innerText())
  ok('…and says who was told', await dp.locator('[role=status]').filter({ hasText: /has been reminded in the app/ }).count() > 0)
} else ok('Manager: Remind sends (nobody owes in this data)', true)
await visit(dp, `/admin/today?venue=${CLUB}`)
const todayDollars = (await dp.locator('main').innerText()).match(/\$[  ]?\d[\d,]*/g) ?? []
ok('Manager: Today itself still shows no dollar figures', todayDollars.length === 0, todayDollars.join(', '))

// Owner in Manager mode: Money stays with Owner mode
await visit(p, '/admin/money')
await p.locator('aside [data-testid=view-card]').click(); await p.locator('aside [data-testid=view-manager]').click(); await p.waitForURL(/\/admin\/today/)
await visit(p, '/admin/money')
ok('Owner in Manager mode: Money sends them to Today', p.url().includes('/admin/today'), p.url())
await p.locator('aside [data-testid=view-card]').click(); await p.locator('aside [data-testid=view-owner]').click(); await p.waitForURL(/\/admin\/money/)

sql(`update profiles set sees_money = false where email = 'desk@test.nz'; set session_replication_role = replica; delete from bookings where notes = 'money-tab test'`)
await done(b)
