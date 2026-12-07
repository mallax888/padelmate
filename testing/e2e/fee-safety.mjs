// Fee safety: only named people can change a club's fee; a rise needs 30 days' notice and the owner is told (bell);
// a waiting change can be cancelled; a cut starts today; a due change switches on by itself; the cap is 10%; the owner
// sees what's coming on their Payouts card; and the monthly fee statement (page + spreadsheet) adds up.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'

const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const V = 'auckland-takapuna'
const today = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date, 'YYYY-MM-DD')`)
const plus = n => sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + ${n}, 'YYYY-MM-DD')`)
const fee = () => sql(`select fee_percent from club_stripe_accounts where venue_slug = '${V}'`)
const waitingRows = () => Number(sql(`select count(*) from club_fee_changes where venue_slug = '${V}' and applied_at is null and cancelled_at is null`))

// Set-up: the club has a Stripe account at 2.5%, no fee changes, and Ben is (for now) a second club owner.
const hadAccount = sql(`select fee_percent || '|' || fee_fixed from club_stripe_accounts where venue_slug = '${V}'`)
if (!hadAccount) sql(`insert into club_stripe_accounts (venue_slug, stripe_account_id, fee_percent, fee_fixed) values ('${V}', 'acct_feetest', 2.5, 0)`)
else sql(`update club_stripe_accounts set fee_percent = 2.5, fee_fixed = 0 where venue_slug = '${V}'`)
sql(`delete from club_fee_changes where venue_slug = '${V}'`)
sql(`delete from payment_accounts where payment_intent like 'pi_feetest_%'`)
const benWas = sql(`select role || '|' || coalesce(managed_venue_slug, '') || '|' || coalesce(managed_country, '') from profiles where id = '${PEOPLE.ben.id}'`).split('|')
sql(`delete from notifications where user_id = '${PEOPLE.ben.id}' and type = 'fee_change'`)

const post = (page, body) => page.evaluate(async b => { const r = await fetch('/api/platform/club-fees', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) } }, body)
const browser = await chromium.launch()
try {
  // 1. An all-clubs admin whose email isn't named can't change fees.
  sql(`update profiles set role = 'admin', managed_venue_slug = null, managed_country = null where id = '${PEOPLE.ben.id}'`)
  const b = await open(browser, 'ben')
  const r403 = await post(b.page, { venueSlug: V, percent: '2', startsOn: today })
  ok('an admin not named in PLATFORM_ADMIN_EMAILS gets 403', r403.status === 403, JSON.stringify(r403))
  await visit(b.page, '/platform')
  ok('…and they don\'t get the platform fee list at all', await b.page.locator('[data-testid=fee-change]').count() === 0)
  await b.ctx.close()
  sql(`update profiles set managed_venue_slug = '${V}' where id = '${PEOPLE.ben.id}'`) // now Ben owns Takapuna

  // 2. The named platform admin.
  const o = await open(browser, 'owner')
  const capped = await post(o.page, { venueSlug: V, percent: '12', startsOn: plus(40) })
  ok('a fee over 10% is refused', capped.status === 400, JSON.stringify(capped))
  const soon = await post(o.page, { venueSlug: V, percent: '3.5', startsOn: plus(5) })
  ok('a rise sooner than 30 days is refused', soon.status === 400 && /30 days/.test(soon.j.error ?? ''), JSON.stringify(soon))
  ok('nothing was saved for refused changes', waitingRows() === 0)

  // 3. Schedule a rise on the platform screen: form, confirm, then it shows as waiting.
  await visit(o.page, '/platform')
  const card = o.page.locator(`[data-testid=fee-${V}]`)
  ok('the club shows on the platform fee list at 2.5%', /2\.5%/.test(await card.locator('[data-testid=fee-now]').innerText().catch(() => '')))
  await card.locator('[data-testid=fee-change]').click()
  await card.locator('[data-testid=fee-percent]').fill('3.5')
  await card.locator('[data-testid=fee-starts]').fill(plus(5))
  ok('Continue is blocked when the rise is too soon', await card.locator('[data-testid=fee-continue]').isDisabled())
  await card.locator('[data-testid=fee-starts]').fill(plus(30))
  await card.locator('[data-testid=fee-continue]').click()
  ok('a confirm step appears before anything changes', await card.locator('[data-testid=fee-confirm]').isVisible() && waitingRows() === 0)
  await card.locator('[data-testid=fee-confirm-go]').click()
  await card.locator('[data-testid=fee-waiting]').waitFor({ timeout: 10000 }).catch(() => {})
  ok('the rise is waiting, 30 days out', waitingRows() === 1 && sql(`select to_char(starts_at at time zone 'Pacific/Auckland', 'YYYY-MM-DD') from club_fee_changes where venue_slug = '${V}' and applied_at is null and cancelled_at is null`) === plus(30))
  ok('the current fee has not changed yet', fee() === '2.50')
  ok('the club owner got a bell notice', Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type = 'fee_change'`)) === 1)
  ok('the named platform admin is not sent their own notice', Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.owner.id}' and type = 'fee_change'`)) === 0)
  const two = await post(o.page, { venueSlug: V, percent: '4', startsOn: plus(40) })
  ok('only one change can wait at a time', two.status === 409, JSON.stringify(two))

  // 4. The owner sees it coming on their Payouts card.
  const pay = await o.page.evaluate(async v => (await fetch(`/api/club/payouts?venueSlug=${v}`)).json(), V)
  ok('the Payouts card knows the waiting change', pay.feeWaiting?.to?.percent === 3.5 && pay.feeWaiting?.startsOn === plus(30), JSON.stringify(pay.feeWaiting))

  // 5. Cancel it.
  await card.locator('[data-testid=fee-cancel]').click()
  await o.page.waitForTimeout(1500)
  ok('the waiting change can be cancelled', waitingRows() === 0 && Number(sql(`select count(*) from club_fee_changes where venue_slug = '${V}' and cancelled_at is not null`)) === 1)

  // 6. A cut starts straight away.
  const cut = await post(o.page, { venueSlug: V, percent: '2', startsOn: today })
  ok('a cut can start today', cut.status === 200 && cut.j.startedNow === true && fee() === '2.00', JSON.stringify(cut) + ' fee ' + fee())

  // 7. A rise whose day has come switches on by itself.
  const rise = await post(o.page, { venueSlug: V, percent: '2.5', startsOn: plus(31) })
  ok('a second rise is scheduled', rise.status === 200 && fee() === '2.00')
  sql(`update club_fee_changes set starts_at = now() - interval '1 minute' where venue_slug = '${V}' and applied_at is null and cancelled_at is null`)
  await visit(o.page, '/platform')
  ok('a due change switches on by itself', fee() === '2.50' && waitingRows() === 0, 'fee ' + fee())
  const hist = await o.page.locator(`[data-testid=fee-${V}] [data-testid=fee-history]`).textContent().catch(() => '')
  ok('the fee history lists the changes', /2\.5%/.test(hist) && /2%/.test(hist), hist.slice(0, 200))

  // 8. The monthly fee statement adds up.
  sql(`insert into payment_accounts (payment_intent, stripe_account, venue_slug, paid_cents, app_fee_cents, stripe_fee_cents, created_at) values
    ('pi_feetest_one', 'acct_feetest', '${V}', 4000, 100, 150, now()), ('pi_feetest_two', 'acct_feetest', '${V}', 2000, 50, null, now())`)
  const monthWhere = `venue_slug = '${V}' and to_char(created_at at time zone 'Pacific/Auckland', 'YYYY-MM') = to_char(now() at time zone 'Pacific/Auckland', 'YYYY-MM')`
  const [n, toClub, feeSum] = sql(`select count(*) || '|' || coalesce(sum(paid_cents - app_fee_cents - coalesce(stripe_fee_cents, 0)), 0) || '|' || coalesce(sum(app_fee_cents), 0) from payment_accounts where ${monthWhere}`).split('|').map(Number)
  const v = await visit(o.page, `/admin/fees?venue=${V}`)
  ok('the fee statement page loads', v.status === 200 && !v.broken && !v.wide)
  ok('it lists every card payment this month', await o.page.locator('[data-testid=statement-line]').count() === n, `${n} in db`)
  const csv = await o.page.evaluate(async u => { const r = await fetch(u); return { status: r.status, type: r.headers.get('content-type'), t: await r.text() } }, `/api/admin/fee-statement?venue=${V}&month=${today.slice(0, 7)}`)
  const total = csv.t.trim().split('\n').pop().split(',')
  ok('the spreadsheet downloads', csv.status === 200 && /text\/csv/.test(csv.type ?? ''))
  ok('the spreadsheet totals match the payments', total[0] === 'Total' && total[3] === (feeSum / 100).toFixed(2) && total[5] === (toClub / 100).toFixed(2), total.join(','))
  await visit(o.page, `/admin/money?venue=${V}`)
  ok('the Money tab links to the fee statement', await o.page.locator('[data-testid=money-deeper] a[href*="/admin/fees"]').count() === 1)
  await visit(o.page, '/club-terms')
  ok('club terms point to Payouts and promise 30 days', /Club settings › Payouts/.test(await o.page.content()) && /30 days/.test(await o.page.content()))
  await o.ctx.close()

  // 9. A manager can't see the statement.
  const d = await open(browser, 'desk')
  const dr = await d.page.evaluate(async u => (await fetch(u)).status, `/api/admin/fee-statement?venue=${V}&month=${today.slice(0, 7)}`)
  ok('a manager cannot download the fee statement', dr === 403 || dr === 401, String(dr))
  await d.ctx.close()
} finally {
  sql(`delete from club_fee_changes where venue_slug = '${V}'`)
  sql(`delete from payment_accounts where payment_intent like 'pi_feetest_%'`)
  sql(`delete from notifications where type = 'fee_change'`)
  if (!hadAccount) sql(`delete from club_stripe_accounts where venue_slug = '${V}' and stripe_account_id = 'acct_feetest'`)
  else { const [p, f] = hadAccount.split('|'); sql(`update club_stripe_accounts set fee_percent = ${p}, fee_fixed = ${f} where venue_slug = '${V}'`) }
  sql(`update profiles set role = '${benWas[0]}', managed_venue_slug = ${benWas[1] ? `'${benWas[1]}'` : 'null'}, managed_country = ${benWas[2] ? `'${benWas[2]}'` : 'null'} where id = '${PEOPLE.ben.id}'`)
}
await done(browser)
