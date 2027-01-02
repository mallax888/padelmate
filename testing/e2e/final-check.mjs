// The final run-through's fixes: a new player is told to check their email after signing up, "are you sure?" is the
// app's own sheet (never the browser's grey box, which shows the web address), a player can cancel a booking through
// it, the club can too, and every club page opens on the owner's own club.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const pick = out => out.split('\n').find(l => /^[0-9a-f-]{36}$/.test(l))
const CLUB = 'auckland-takapuna'
const clean = () => sql(`delete from bookings where notes = 'final-check'`)
clean()
const court = sql(`select id from courts where venue_slug = '${CLUB}' and name = 'Court 3' limit 1`)
const mk = (days, hour, paid) => pick(sql(`set session_replication_role = replica; insert into bookings (user_id, court_id, date, start_time, end_time, duration_minutes, status, price_nzd, payment_method, notes, stripe_payment_id)
  values ('${PEOPLE.cara.id}', '${court}', current_date + ${days}, make_time(${hour}, 0, 0), make_time(${hour + 1}, 0, 0), 60, 'confirmed', 70, 'card', 'final-check', ${paid ? "'pi_final'" : 'null'}) returning id`))
// Each with its own start time, so the rows can be told apart.
const paid = mk(9, 8, true), unpaid = mk(9, 9, false), clubs = mk(2, 7, false)
const status = id => sql(`select status from bookings where id = '${id}'`)
const openCancel = async (p, time) => {
  await visit(p, '/mybookings')
  await p.locator('[data-testid=booking-row]', { hasText: time }).first().click(); await p.waitForTimeout(800)
  await p.locator('button:has-text("Cancel booking") >> visible=true').first().click()
  // A paid game asks where the money goes; an unpaid one just asks if you're sure.
  const box = p.locator('[data-testid=ask], [data-testid=cancel-money]'); await box.waitFor({ timeout: 8000 }).catch(() => {})
  return (await box.textContent().catch(() => '')) ?? ''
}

const b = await chromium.launch()
try {
  // Just signed up: the login page says where the email went, fills in the address, and it stays put.
  const anon = await open(b, null, { viewport: { width: 390, height: 844 } }); const ap = anon.page
  await visit(ap, '/auth/signup')
  await ap.evaluate(() => sessionStorage.setItem('pm_check_email', 'new.player@test.nz'))
  await visit(ap, '/auth/login?check=email')
  await ap.waitForTimeout(5000)
  ok('After sign-up: a Check your email card that stays', /Check your email/.test(await ap.locator('[data-testid=check-email]').textContent() ?? ''))
  ok('…naming the address, which is filled in', /new\.player@test\.nz/.test(await ap.locator('[data-testid=check-email]').textContent() ?? '') && await ap.inputValue('#login-email') === 'new.player@test.nz')
  await visit(ap, '/auth/login')
  ok('Log in opens one tap first: Google, and email behind its own button', await ap.locator('[data-testid=google-button]').count() === 1 && await ap.locator('#login-email').count() === 0 && await ap.locator('[data-testid=login-with-email]').count() === 1)
  await ap.click('[data-testid=login-with-email]')
  ok('…tapping it shows the email form', await ap.locator('#login-email').isVisible())
  ok('An ordinary log in has no such card', await ap.locator('[data-testid=check-email]').count() === 0)

  // A player cancels: the app's own sheet, Keep it does nothing, Cancel booking cancels.
  const c = await open(b, 'cara', { viewport: { width: 390, height: 844 } }); const p = c.page
  let dialogs = 0; p.on('dialog', d => { dialogs++; d.dismiss() })
  const paidText = await openCancel(p, '8:00 am')
  ok('Player: Cancel opens the app\'s own sheet', /Cancel this booking\?/.test(paidText) && dialogs === 0)
  ok('…saying what comes back, in plain words', /you get all of it back/.test(paidText) && /Padel Wallet/.test(paidText) && /Back to my card/.test(paidText) && !/FULL REFUND/.test(paidText), paidText.slice(0, 200))
  await p.click('[data-testid=sheet-cancel]'); await p.waitForTimeout(800)
  ok('Keep it: nothing happens', status(paid) === 'confirmed' && await p.locator('[data-testid=ask], [data-testid=cancel-money]').count() === 0)
  // Cancel booking really cancels (an unpaid one: the test copy's card stand-in can't refund).
  const unpaidText = await openCancel(p, '9:00 am')
  ok('Unpaid: says nothing is charged', /No payment has been charged/.test(unpaidText), unpaidText.slice(0, 160))
  await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(2500)
  ok('Cancel booking: it is cancelled', status(unpaid) === 'cancelled', status(unpaid))

  // Every club page opens on the owner's own club; the club cancels through the same sheet.
  const o = await open(b, 'owner', { viewport: { width: 390, height: 844 } }); const op = o.page
  let odialogs = 0; op.on('dialog', d => { odialogs++; d.dismiss() })
  await visit(op, '/admin?tab=board')
  ok('Board opens on the owner\'s own club', /Takapuna/.test(await op.locator('[data-testid=club-picker]').first().textContent().catch(() => '') ?? ''))
  await visit(op, '/players')
  ok('Players opens on the owner\'s own club', /Takapuna/.test(await op.locator('[data-testid=club-picker]').first().textContent().catch(() => '') ?? ''))
  await visit(op, '/admin?tab=bookings')
  ok('Bookings opens on the owner\'s own club', /Takapuna/.test(await op.locator('[data-testid=club-picker]').first().textContent().catch(() => '') ?? ''))
  const btn = op.locator(`[data-booking-id="${clubs}"] [data-testid=booking-cancel]`)
  ok('(the club\'s booking is listed)', await btn.count() === 1)
  await btn.evaluate(el => el.click())
  await op.waitForSelector('[data-testid=ask]', { timeout: 8000 }).catch(() => {})
  ok('Club: cancelling asks in the app\'s own sheet', await op.locator('[data-testid=ask]').count() === 1 && odialogs === 0 && /refunded in full/.test(await op.locator('[data-testid=ask]').textContent() ?? ''))
  await op.click('[data-testid=sheet-action]').catch(() => {}); await op.waitForTimeout(2500)
  ok('…and Cancel booking cancels it', status(clubs) === 'cancelled', status(clubs))
} finally {
  clean()
}
await done(b)
