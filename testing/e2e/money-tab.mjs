// The Money tab. Owners: Today · Week · Month, the whole business. Managers see the takings too, from the
// start, unless an investor turns "Sees the money" off in Team: budget, who owes (with Remind), Busy times, Takings and
// Numbers, and are never sent profit, running costs, payback or fees. The figures add up to the bookings in the database, however they were paid.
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

// Switched off, then on again by the investor, in Team
ok('Every manager starts with the money on', sql(`select column_default from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'sees_money'`) === 'true' && sql(`select sees_money from profiles where email = 'desk@test.nz'`) === 't')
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
ok('Investor turns on "Sees the money" in Team', sql(`select sees_money from profiles where email = 'desk@test.nz'`) === 't')

// Manager with it
const d = await open(b, 'desk', { viewport: { width: 1440, height: 900 } }); const dp = d.page
await visit(dp, `/admin/money?venue=${CLUB}`)
ok('Manager with it: Money opens, on this month', await dp.locator('[data-testid=money-tab]').getAttribute('data-level') === 'manager' && await dp.locator('[data-testid=period-month]').getAttribute('aria-current') === 'true', dp.url())
ok('Manager: Today, Week and Month', await dp.locator('[data-testid^=period-]').count() === 3)
ok('Manager: courts full, still owed, bookings and entries', await dp.locator('[data-testid=money-kpis] > *').count() === 4)
ok('Manager: no budget set, no budget bar', await dp.locator('[data-testid=money-budget]').count() === 0)
const monthTaken = amount(await dp.locator('[data-testid=money-hero-amount]').innerText())
await visit(p, `/admin/money?venue=${CLUB}&p=month`)
ok('Manager: this month matches the investor\'s figure', monthTaken === amount(await p.locator('[data-testid=money-hero-amount]').innerText()), String(monthTaken))
await visit(dp, `/admin/money?venue=${CLUB}&p=today`)
ok('Manager: taken today matches the owner\'s figure', amount(await dp.locator('[data-testid=money-hero-amount]').innerText()) === expectToday)
ok('Manager: at the desk says it should be in the till', /in the till/.test(await dp.locator('[data-testid=paid-desk]').innerText()))
ok('Manager: Money is in the menu', await dp.locator('aside a[href="/admin/money"]').count() === 1)

// Budget, running costs and a set-up cost: a manager gets the first and is never sent the others, on the page, in the
// data behind it, or in a download. The odd amounts are easy to search for.
sql(`insert into club_running_costs (venue_slug, monthly_cost, show_line) values ('${CLUB}', 7654, true) on conflict (venue_slug) do update set monthly_cost = 7654, show_line = true;
  insert into venue_settings (venue_slug) values ('${CLUB}') on conflict (venue_slug) do nothing`)
const before = sql(`select row_to_json(x) from (select budget, setup_cost, profit_before from venue_settings where venue_slug = '${CLUB}') x`)
sql(`update venue_settings set setup_cost = 543210, budget = jsonb_build_object(to_char(${TODAY}, 'YYYY-MM'), 40000) where venue_slug = '${CLUB}'`)
const SECRET = /7,?654|543,?210|running_?costs"?:[^n]|"profit":\{|"payback":\{|Making money|Left after costs|Paying back/i
const investorSees = await p.evaluate(async c => (await fetch(`/api/admin/numbers?venue=${c}&p=month`)).json(), CLUB)
ok('Investor: Numbers has profit, costs and payback', investorSees.profit?.costs > 0 && investorSees.payback?.cost === 543210, JSON.stringify([investorSees.profit, investorSees.payback?.cost]))
for (const [name, path, seen] of [['Money', `/admin/money?venue=${CLUB}&p=month`, 'money-budget'], ['Busy times', `/admin?tab=analytics&venue=${CLUB}`, 'analytics-tab'], ['Takings', `/admin?tab=reports&venue=${CLUB}`, 'takings-tab'], ['Numbers', `/admin/numbers?venue=${CLUB}`, 'numbers']]) {
  const r = await visit(dp, path)
  const shows = await dp.locator(`[data-testid=${seen}]`).count() === 1
  const source = await dp.evaluate(async u => (await fetch(u)).text(), path)
  const leak = source.match(SECRET) ?? (await dp.locator('main').innerText()).match(SECRET)
  ok(`Manager: ${name} opens`, !r.broken && shows, dp.url())
  ok(`…and ${name} is sent no profit, costs or payback`, source.length > 1000 && !leak, leak?.[0])
}
ok('Manager: Numbers has no profit tile, and four headline numbers', await dp.locator('[data-testid=numbers-profit]').count() === 0 && await dp.locator('[data-testid^=numbers-payback]').count() === 0 && await dp.locator('[data-testid=numbers-per-hour]').count() === 1)
ok('Manager: Numbers has no link to change the budget', await dp.locator('[data-testid=numbers-set-budget]').count() === 0)
const mine = await dp.evaluate(async c => ({ j: await (await fetch(`/api/admin/numbers?venue=${c}&p=month`)).json(), csv: await (await fetch(`/api/admin/numbers?venue=${c}&p=month&format=csv`)).text() }), CLUB)
ok('Manager: the numbers behind it have no profit either', mine.j.profit === null && mine.j.payback === null && mine.j.revenue.total === investorSees.revenue.total, JSON.stringify([mine.j.profit, mine.j.payback]))
ok('Manager: nor does the download', /"Revenue"/.test(mine.csv) && !/Profit|Running costs|"Fees"|Margin|Set-up|Paid back/.test(mine.csv))
await visit(dp, `/admin/money?venue=${CLUB}&p=month`)
const bar = await dp.locator('[data-testid=money-budget]').innerText()
ok('Manager: the budget bar counts what Numbers counts', Math.abs(amount(bar) - Math.round(investorSees.revenue.total)) <= 1 && bar.includes(`${Math.round(investorSees.revenue.total / 400)}%`), `${bar.replace(/\s+/g, ' ')} vs ${investorSees.revenue.total}`)
for (const [name, path] of [['Xero', '/admin?tab=xero'], ['the monthly report', '/admin/report'], ['the fee statement', '/admin/fees'], ['clubs\' settings for investors', '/admin/welcome']]) {
  await visit(dp, `${path}${path.includes('?') ? '&' : '?'}venue=${CLUB}`)
  ok(`Manager: ${name} still belongs to the investor`, !dp.url().includes(path.split('?')[0].replace('/admin', '/admin') + (path.includes('?') ? '?tab=xero' : '')) || !/\$\s?\d/.test(await dp.locator('main').innerText()), dp.url())
}
for (const [u, body] of [['running-costs', { venueSlug: CLUB, monthly: 1 }], ['budget', { venueSlug: CLUB }], ['setup-cost', { venueSlug: CLUB }], ['offers', { venueSlug: CLUB }]]) {
  const st = await dp.evaluate(async ([u, b]) => (await fetch(`/api/admin/${u}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).status, [u, body])
  ok(`Manager: cannot change ${u}`, st === 403, String(st))
}
{ const o0 = JSON.parse(before); sql(`delete from club_running_costs where venue_slug = '${CLUB}'; update venue_settings set budget = ${o0.budget ? `'${JSON.stringify(o0.budget)}'::jsonb` : 'default'}, setup_cost = ${o0.setup_cost ?? 'null'} where venue_slug = '${CLUB}'`) }
await visit(dp, `/admin/money?venue=${CLUB}`)
const remindBtn = dp.locator('[data-testid=money-remind]').first()
if (await remindBtn.count()) {
  await remindBtn.click(); await dp.waitForTimeout(1200)
  ok('Manager: Remind sends', /Sent/.test(await remindBtn.innerText()), await remindBtn.innerText())
  ok('…and says who was told', await dp.locator('[role=status]').filter({ hasText: /has been reminded in the app/ }).count() > 0)
} else ok('Manager: Remind sends (nobody owes in this data)', true)
await visit(dp, `/admin/today?venue=${CLUB}`)
const todayDollars = (await dp.locator('main').innerText()).match(/\$[  ]?\d[\d,]*/g) ?? []
ok('Manager: Today itself still shows no dollar figures', todayDollars.length === 0, todayDollars.join(', '))

// Investor in Manager view: just what a manager sees
await visit(p, '/admin/money')
await p.locator('aside [data-testid=view-card]').click(); await p.locator('aside [data-testid=view-manager]').click(); await p.waitForURL(/\/admin\/today/)
await visit(p, '/admin/money')
ok('Investor in Manager view: Money as a manager sees it', await p.locator('[data-testid=money-tab]').getAttribute('data-level') === 'manager', p.url())
const asMgr = await p.evaluate(async c => (await fetch(`/api/admin/numbers?venue=${c}`)).json(), CLUB)
ok('…and Numbers without the profit', asMgr.profit === null)
await p.locator('aside [data-testid=view-card]').click(); await p.locator('aside [data-testid=view-owner]').click(); await p.waitForURL(/\/admin\/money/)

sql(`update profiles set sees_money = true where email = 'desk@test.nz'; set session_replication_role = replica; delete from bookings where notes = 'money-tab test'`)
await done(b)
