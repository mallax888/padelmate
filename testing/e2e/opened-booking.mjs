// An opened booking in My bookings, on a phone and a computer: a round arrow on the ticket closes it, one bar holds Chat,
// Directions and Calendar, and Change and Cancel sit side by side with what each costs under it (paid, paid from the wallet,
// too late, not paid). "You're booked!" has one Tell your group and no Calendar.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-v', 'ON_ERROR_STOP=1', '-At', '-q', '-c', q]).toString().trim()
const C = 'auckland-takapuna', N = 'opened-booking', R = 'set session_replication_role = replica;', NOW = `(now() at time zone 'Pacific/Auckland')`
const courts = sql(`select id from courts where venue_slug = '${C}' and is_active order by name limit 4`).split('\n')
const clean = () => sql(`${R} delete from booking_splits where booking_id in (select id from bookings where notes = '${N}'); delete from bookings where notes = '${N}'`)
clean()
// `when` is a date and time in New Zealand; every game keeps a rule of 24 hours, then half back.
const game = (i, when, paidBy, pi, who = 'alice') => sql(`${R} insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id, cancel_hours, cancel_after)
  select '${PEOPLE[who].id}', '${courts[i]}', t::date, t::time, (t + interval '59 minutes')::time, 60, 'confirmed', 64, '${paidBy}', '${N}', ${pi ? `'${pi}'` : 'null'}, 24, 'half' from (select date_trunc('hour', ${when}) as t) x returning id`)
const paid = game(0, `${NOW}::date + 12 + time '14:00'`, 'card', 'pi_opened_1'), wallet = game(1, `${NOW}::date + 12 + time '15:00'`, 'gift', null)
const late = game(2, `${NOW} + interval '5 hours'`, 'card', 'pi_opened_2'), owed = game(3, `${NOW}::date + 12 + time '16:00'`, 'counter', null)
// A game Cara booked that Alice paid her share of: it opens with the same bar.
const joined = game(0, `${NOW}::date + 13 + time '14:00'`, 'card', 'pi_opened_3', 'cara')
sql(`insert into booking_splits (booking_id, invited_by, user_id, amount_nzd, status) values ('${joined}', '${PEOPLE.cara.id}', '${PEOPLE.alice.id}', 16, 'paid')`)
const b = await chromium.launch()
const shot = async (p, name) => { if (process.env.SHOT) { await p.evaluate(() => document.fonts.ready); console.log(`PIC|${name}.png|${(await p.screenshot()).toString('base64')}`) } }
try {
  for (const [name, view] of [['phone', { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }], ['computer', { viewport: { width: 1280, height: 860 } }]]) {
    for (const scheme of ['dark', 'light']) {
      const { page: p, ctx, errors } = await open(b, 'alice', { ...view, colorScheme: scheme, ...(process.env.SHOT ? { deviceScaleFactor: 2 } : {}) })
      const at = `${name}, ${scheme}`
      for (const [id, kind, change, cancel] of [[paid, 'paid', 'pay any difference', 'full refund'], [wallet, 'wallet', 'pay any difference', 'back in your wallet'], [late, 'late', 'closed 24 hours before', 'half back in wallet'], [owed, 'not-paid', 'pay any difference', 'no charge']]) {
        await visit(p, `/mybookings?open=${id}`)
        const box = p.locator(`#booking-${id}`), act = box.locator('[data-testid=booking-actions]')
        await act.waitFor({ timeout: 10000 }); await act.evaluate(e => e.scrollIntoView({ block: 'end' })); await p.evaluate(() => window.scrollBy(0, 110)); await p.waitForTimeout(300)
        await shot(p, `${name}-${scheme}-${kind}`)
        const words = (await act.innerText()).replace(/\s+/g, ' ').trim()
        ok(`${at}, ${kind}: Change and Cancel say what they cost`, words === `Change booking ${change} Cancel booking ${cancel}`, words)
        const fit = await box.evaluate(e => {
          const r = q => [...e.querySelectorAll(q)].map(x => { const g = x.getBoundingClientRect(); return { l: g.left, t: g.top, w: g.width, h: g.height, r: g.right, b: g.bottom } })
          const over = [...e.querySelectorAll('[data-testid=booking-bar] *, [data-testid=booking-actions] *, [data-testid=booking-ticket] *')].filter(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline' && x.clientWidth > 0 && x.textContent.trim() && !x.closest('svg')).map(x => x.textContent.slice(0, 40))
          const small = [...e.querySelectorAll('[data-testid=booking-actions] small')].map(x => x.getBoundingClientRect().height)
          return { bar: r('[data-testid=booking-bar] a'), act: r('[data-testid=booking-actions] > button'), close: r('[data-testid=booking-close]')[0], ticket: r('[data-testid=booking-ticket]')[0], over, small, wide: document.documentElement.scrollWidth > innerWidth + 1 }
        })
        ok(`${at}, ${kind}: one bar of three, all the same size`, fit.bar.length === 3 && fit.bar.every(x => Math.abs(x.w - fit.bar[0].w) < 2 && x.t === fit.bar[0].t && x.h >= 44), JSON.stringify(fit.bar))
        ok(`${at}, ${kind}: Change and Cancel are the same size, side by side`, fit.act.length === 2 && fit.act[0].t === fit.act[1].t && Math.abs(fit.act[0].w - fit.act[1].w) < 2 && Math.abs(fit.act[0].h - fit.act[1].h) < 1)
        ok(`${at}, ${kind}: every word fits, each small line on one line`, !fit.over.length && !fit.wide && fit.small.every(h => h < 24), JSON.stringify([fit.over, fit.small, fit.wide]))
        ok(`${at}, ${kind}: the arrow is on the ticket, at the right`, fit.close.r <= fit.ticket.r && fit.close.t >= fit.ticket.t && fit.close.b <= fit.ticket.b && fit.ticket.r - fit.close.r < 30)
      }
      await visit(p, '/mybookings'); const j = p.locator(`#booking-${joined}`); await j.locator('[data-testid=joined-row]').click(); await j.locator('[data-testid=joined-bar]').waitFor({ timeout: 8000 })
      await j.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await shot(p, `${name}-${scheme}-joined`)
      ok(`${at}: a game you joined opens with the same bar and arrow`, (await j.locator('[data-testid=joined-bar]').innerText()).replace(/\s+/g, ' ').trim() === 'Chat Directions Calendar' && await j.locator('[data-testid=joined-ticket] [data-testid=joined-close]').isVisible())
      if (scheme === 'dark') {
        await visit(p, `/mybookings?open=${paid}`)
        const box = p.locator(`#booking-${paid}`)
        await box.locator('[data-testid=booking-reschedule]').click()
        ok(`${at}: Change booking opens it`, await p.locator('[data-testid=change-booking]').waitFor({ timeout: 8000 }).then(() => true, () => false))
        await visit(p, `/mybookings?open=${paid}`)
        await box.locator('[data-testid=booking-cancel]').click()
        ok(`${at}: Cancel booking asks first, and nothing is cancelled yet`, await p.locator('[data-testid=cancel-money], [data-testid=ask]').first().waitFor({ timeout: 8000 }).then(() => true, () => false) && sql(`select status from bookings where id = '${paid}'`) === 'confirmed')
        await visit(p, `/mybookings?open=${paid}`)
        await box.locator('[data-testid=booking-close]').click()
        ok(`${at}: the round arrow closes it`, await p.locator('[data-testid=booking-open]').count() === 0 && await box.locator('[data-testid=booking-row]').isVisible())
      }
      await visit(p, `/mybookings?payment=success&booking=${paid}`)
      const cel = p.locator('[data-testid=booked-celebration]'); await cel.waitFor({ timeout: 10000 }); await p.waitForTimeout(2800)
      await shot(p, `${name}-${scheme}-booked`)
      const tell = cel.locator('[data-testid=booked-share]:visible'), ticket = await cel.locator('[data-testid=answered-booking]').boundingBox(), t = await tell.first().boundingBox()
      ok(`${at}: You're booked has one Tell your group and no Calendar`, await tell.count() === 1 && !/calendar/i.test(await cel.innerText()))
      ok(`${at}: …${name === 'phone' ? 'full width under the ticket' : 'on the ticket'}`, name === 'phone' ? t.y >= ticket.y + ticket.height && Math.abs(t.width - ticket.width) < 2 : t.y > ticket.y && t.y + t.height < ticket.y + ticket.height && t.width < 260, JSON.stringify([t, ticket]))
      if (name === 'phone') { const bar = await p.locator('[data-testid=tab-bar]').boundingBox(); ok(`${at}: …and it shows above the bottom menu without scrolling`, t.y + t.height <= bar.y, `${t.y + t.height} / ${bar.y}`) }
      ok(`${at}: no page errors`, errors.length === 0, errors.join(' | '))
      await ctx.close()
    }
  }
} finally { clean() }
await done(b)
