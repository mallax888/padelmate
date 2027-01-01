// Renewing a plan: a line on Home in its last week, Renew on Membership that keeps the days left, one alert and one email
// 3 days before, "Get it back" for a week after it ends, and nothing for anyone it isn't for.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
const psql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), R = 'set session_replication_role = replica;'
const { alice, ben, cara } = PEOPLE, V = 'auckland-takapuna', N = 'renew-test', all = `'${alice.id}', '${ben.id}', '${cara.id}'`, OUT = '/tmp/padelmate-outbox'
const was = psql(`select string_agg(id || '=' || coalesce(membership_tier, 'casual') || '=' || coalesce(home_venue_slug, ''), ',') from profiles where id in (${all})`)
const clean = () => psql(`${R} delete from bookings where notes = '${N}'; delete from membership_subscriptions where user_id in (${all}); delete from notifications where user_id in (${all}) and type like 'membership%'`)
const put = (w, tier, days, st = 'active', old = 28) => psql(`${R} insert into membership_subscriptions (user_id, tier, status, started_at, ends_at, created_at) values ('${w.id}', '${tier}', '${st}', now() - interval '${old} days', now() + interval '${days} days', now() - interval '${old} days'); ${st === 'active' ? `update profiles set membership_tier = '${tier}' where id = '${w.id}'` : ''}`)
const job = async () => (await fetch(`${BASE}/api/cron/expire-memberships`, { headers: { authorization: 'Bearer cron_test_padelmate' } })).json()
const notes = (w, type) => Number(psql(`select count(*) from notifications where user_id = '${w.id}' and type like '${type}%'`)), mails = w => fs.existsSync(OUT) ? fs.readdirSync(OUT).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(`${OUT}/${f}`, 'utf8'))).filter(m => [].concat(m.to).includes(w.email) && /plan ends/.test(m.subject)) : []
clean(); psql(`${R} update profiles set home_venue_slug = '${V}', membership_tier = 'casual' where id in (${all})`); fs.rmSync(OUT, { recursive: true, force: true })
const court = psql(`select id from courts where venue_slug = '${V}' and is_active order by name desc limit 1`)
const play = (w, d) => psql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, discount_applied, payment_method, stripe_payment_id, notes) values ('${w.id}', '${court}', (now() at time zone 'Pacific/Auckland')::date - ${d}, '06:05', '07:35', 90, 'confirmed', 68, 0.15, 'card', 'pi_rn_${d}', '${N}')`)
const b = await chromium.launch(), SE = { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }
const [a, bn, c] = await Promise.all([open(b, 'alice', SE), open(b, 'ben', SE), open(b, 'cara', SE)]), p = a.page
try {
  // Alice: Club, 3 days left, told yesterday, 8 games this month ($96.00 saved, more than the $49.00 it cost)
  put(alice, 'club', 3); for (let d = 2; d < 18; d += 2) play(alice, d)
  psql(`${R} insert into notifications (user_id, type, message) values ('${alice.id}', 'membership_ending:/membership', 'Your Club plan ends')`)
  await visit(p, '/home'); const line = await p.innerText('[data-testid=renew-card]')
  ok('Home, last week: which plan, when, what it saved, and Renew', /Club plan ends \w+day/.test(line) && /saved you \$96\.00/.test(line) && /Renew/.test(line), line.replace(/\n/g, ' '))
  ok('…and the older "You’ve saved" card steps aside', await p.locator('[data-testid=saved-card]').count() === 0)
  await p.click('[data-testid=renew-card]'); await p.waitForSelector('[data-testid=plan-renew]')
  ok('Membership: days left, the days are kept, the new date', /3 days left, ends \w+day/.test(await p.innerText('[data-testid=plan-left]')) && /keep your 3 days, so it runs until \d+ \w+/.test(await p.innerText('[data-testid=renew-line]')))
  const until = (await p.innerText('[data-testid=renew-line]')).match(/until (\d+ \w+)/)[1]
  ok('…the last 30 days add up', /8 games/.test(await p.innerText('[data-testid=plan-savings]')) && /\$544\.00/.test(await p.innerText('[data-testid=plan-savings]')) && /\$96\.00/.test(await p.innerText('[data-testid=plan-saved]')))
  ok('…and "Or change plan" lists the other plans, not the one they have', /Casual/.test(await p.innerText('[data-testid=plan-list]')) && !/Your plan/.test(await p.innerText('[data-testid=plan-list]')))
  await p.click('[data-testid=plan-renew-pay]'); await p.getByTestId('pay').waitFor({ timeout: 15000 })
  ok('Renew opens the payment page for $49.00', /49\.00/.test(await p.locator('body').innerText()))
  await p.getByTestId('pay').click(); await p.waitForSelector('[data-testid=plan-renewed]', { timeout: 15000 })
  await p.waitForFunction(() => /You.re renewed/.test(document.querySelector('[data-testid=plan-renewed]')?.innerText ?? ''), null, { timeout: 15000 }).catch(() => {})
  const said = await p.innerText('[data-testid=plan-renewed]')
  ok('Back: "You’re renewed", with the 3 days kept', /You.re renewed/.test(said) && /3 days are kept/.test(said), said)
  ok('…and it runs until the very date it promised', (await p.innerText('[data-testid=plan-until]')).endsWith(until), `${await p.innerText('[data-testid=plan-until]')} / ${until}`)
  ok('…and the note asking Alice to renew is gone from the bell', notes(alice, 'membership_ending') === 0)
  ok('…no Renew left on Membership or Home', await p.locator('[data-testid=plan-renew]').count() === 0 && (await visit(p, '/home'), await p.locator('[data-testid=renew-card]').count()) === 0)

  // Ben: Pro, 2 days left, one game (it cost more than it saved). Cara: Club, 5 days left. The daily job, twice.
  put(ben, 'pro', 3); play(ben, 3); put(cara, 'club', 5)
  const one = await job(), two = await job()
  ok('The daily job tells Ben once, not Alice (renewed) or Cara (5 days to go)', one.reminded === 1 && two.reminded === 0 && notes(ben, 'membership_ending') === 1 && notes(alice, 'membership_ending') === 0 && notes(cara, 'membership_ending') === 0, JSON.stringify([one, two]))
  const m = mails(ben)[0]
  ok('Ben gets one email, with the price and a way to renew', mails(ben).length === 1 && /Your Pro plan ends on \w+day/.test(m.subject) && /\$99\.00/.test(m.html) && /\/membership"/.test(m.html) && /won.t be charged/.test(m.html), m?.subject)
  ok('…that doesn’t claim it saved him money', !/Saved in the last 30 days/.test(m.html))
  await visit(bn.page, '/home'); const bl = await bn.page.innerText('[data-testid=renew-card]')
  ok('…nor does Home', !/saved/.test(bl) && /25% off courts until then/.test(bl), bl.replace(/\n/g, ' '))
  await visit(bn.page, '/membership'); ok('…and Membership says Casual would have cost less', /Casual would have cost[\s\S]*\$\d+\.\d\d less/.test(await bn.page.innerText('[data-testid=plan-savings-best]')))

  // Ben clears the note from the bell. The next day's job must not write again.
  psql(`${R} delete from notifications where user_id = '${ben.id}' and type like 'membership_ending%'; update membership_subscriptions set ends_at = ends_at - interval '1 day' where user_id = '${ben.id}'`)
  ok('Cleared from the bell: no second email the next day', (await job()).reminded === 0 && mails(ben).length === 1)

  // Ben lets it go
  psql(`${R} update membership_subscriptions set ends_at = now() - interval '3 minutes' where user_id = '${ben.id}'`); await job()
  await visit(bn.page, '/home'); const el = await bn.page.innerText('[data-testid=renew-card]')
  ok('After it ends: Home offers it back', /Pro plan ended/.test(el) && /Get it back/.test(el), el.replace(/\n/g, ' '))
  await visit(bn.page, '/membership'); ok('…and so does Membership, a month from today', /has ended/.test(await bn.page.innerText('[data-testid=plan-renew]')) && await bn.page.locator('[data-testid=plan-renew-pay]').count() === 1)
  psql(`${R} update notifications set created_at = now() - interval '8 days' where user_id = '${ben.id}' and type like 'membership_ended%'`)
  await visit(bn.page, '/home'); ok('…for a week, then it’s gone', await bn.page.locator('[data-testid=renew-card]').count() === 0)

  // Cara chooses Casual herself: nobody asks her back.
  await visit(c.page, '/membership'); await c.page.evaluate(() => fetch('/api/membership/downgrade', { method: 'POST' }))
  await visit(c.page, '/home'); ok('Someone who chose Casual is left alone', await c.page.locator('[data-testid=renew-card]').count() === 0)
  // A plan the club has stopped selling
  psql(`${R} delete from membership_subscriptions where user_id = '${cara.id}'`); put(cara, 'gone', 2)
  await visit(c.page, '/home'); await c.page.click('[data-testid=renew-card]'); await c.page.waitForSelector('[data-testid=plan-renew]')
  ok('A plan the club has dropped: no Renew, pick another', /no longer sells/.test(await c.page.innerText('[data-testid=plan-renew]')) && await c.page.locator('[data-testid=plan-renew-pay]').count() === 0)

  // The investor's "Members who left": Alice's old month ending isn't her leaving.
  psql(`${R} update membership_subscriptions set ends_at = now() - interval '2 minutes', status = 'cancelled' where user_id = '${alice.id}' and created_at < now() - interval '1 day'`)
  const o = await open(b, 'owner'); await o.ctx.addCookies([{ name: 'pc_view', value: 'owner', url: BASE }]); await visit(o.page, `/admin/numbers?venue=${V}`)
  const churn = await o.page.locator('[data-testid=numbers-churn]').innerText().catch(() => '')
  // Two paying members, one gone. If a renewed month counted as leaving it would read 67%.
  ok('Numbers: one of two members left (Ben), and renewing isn’t leaving', churn.trim() === '50%', churn.replace(/\n/g, ' '))
  ok('No page errors', ![a, bn, c, o].some(s => s.errors.length), [a, bn, c, o].flatMap(s => s.errors).join(' | '))
} catch (e) { ok('Ran without an error', false, String(e).slice(0, 400)) } finally {
  clean(); for (const w of was.split(',')) { const [id, t, h] = w.split('='); psql(`${R} update profiles set membership_tier = '${t}', home_venue_slug = ${h ? `'${h}'` : 'null'} where id = '${id}'`) }
  await done(b)
}
