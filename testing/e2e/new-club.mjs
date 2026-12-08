// A brand-new club, start to finish: the owner asks on a phone (a missed field is pointed out right there), the
// platform admin approves, and the club is listed as coming soon, not open: no bookings, no gift cards, until its
// owner has set it up. The owner sets a password, answers the set-up questions, sees how many players are waiting,
// and opens it: the club goes live and everyone waiting is told.
import { chromium, devices, open, visit, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const SLUG = 'christchurch', EMAIL = 'hana@newclub.test', CLUB = 'Harbourside Padel Test', FAN = 'fan@newclub.test'
const clean = () => {
  sql(`delete from public.team_invites where email = '${EMAIL}'`)
  sql(`delete from public.profiles where email = '${EMAIL}'; delete from auth.users where email = '${EMAIL}'`)
  sql(`delete from public.club_requests where club_name = '${CLUB}'`)
  sql(`delete from public.club_waitlist where venue_slug = '${SLUG}'`)
  sql(`delete from public.venue_settings where venue_slug = '${SLUG}'`)
}
clean()
const state = () => sql(`select coalesce((select case when is_live then 'live' when coming_soon then 'soon' else 'off' end || '|' || coalesce(is_open_for_booking::text, '') || '|' || coalesce(gift_cards_on::text, '') from public.venue_settings where venue_slug = '${SLUG}'), 'none')`)
const b = await chromium.launch()
try {
  // 1. The request, on a phone.
  const g = await open(b, null, { ...devices['Pixel 7'] })
  await visit(g.page, '/club')
  ok('Form: example answers are marked as examples', (await g.page.getAttribute('#f-clubName', 'placeholder')).startsWith('e.g.'))
  await g.page.click('button[type=submit]'); await g.page.waitForTimeout(800)
  const err = await g.page.evaluate(() => { const e = document.querySelector('[data-testid=request-error]'); return { text: e?.textContent, underClubName: !!e && e.previousElementSibling?.id === 'f-clubName', focused: document.activeElement?.id } })
  ok('Form: a missed field says so right under it, and the cursor goes there', err.underClubName && err.focused === 'f-clubName', JSON.stringify(err))
  for (const [k, v] of [['clubName', CLUB], ['country', 'New Zealand'], ['city', 'Christchurch'], ['courts', '3'], ['contactName', 'Hana Reid'], ['email', EMAIL]]) await g.page.fill(`#f-${k}`, v)
  await g.page.click('button[type=submit]')
  ok('Form: request sent', await g.page.waitForSelector('[data-testid=request-sent]', { timeout: 10000 }).then(() => true).catch(() => false))

  // A player asks to hear when the club opens (as from its coming-soon page).
  sql(`insert into public.club_waitlist (venue_slug, email) values ('${SLUG}', '${FAN}')`)

  // 2. Approved by the platform admin: listed as coming soon, not open, no gift cards.
  const a = await open(b, 'owner', { viewport: { width: 1280, height: 900 } })
  await visit(a.page, '/platform')
  const row = a.page.locator('[data-testid=request-row]').filter({ hasText: CLUB })
  ok('Approve: the button says what happens', /list as coming soon/i.test(await row.locator('[data-testid=approve]').innerText()))
  await row.locator('[data-testid=pick-club]').selectOption(SLUG)
  await row.locator('[data-testid=approve]').click(); await a.page.waitForTimeout(2000)
  ok('Approved: coming soon, not open for booking, gift cards off', state() === 'soon|false|false', state())
  ok('…and the club list on the same screen says so, without reloading', /coming soon/i.test(await a.page.innerText(`[data-testid=club-live-state-${SLUG}]`).catch(() => '')))

  // 3. The owner sets a password from the email.
  const mail = fs.readdirSync('/tmp/padelmate-outbox').map(f => JSON.parse(fs.readFileSync(`/tmp/padelmate-outbox/${f}`, 'utf8'))).filter(m => m.to === EMAIL && /approved/i.test(m.subject)).pop()
  const link = mail?.html.match(/href="([^"]*\/club\/join\/[^"]+)"/)?.[1]
  ok('Email: approval email with a set-password link', !!link)
  const o = await open(b, null, { ...devices['Pixel 7'] })
  await o.page.goto(link.replace(/^https?:\/\/[^/]+/, BASE))
  await o.page.fill('#join-name', 'Hana Reid'); await o.page.fill('#join-pw', 'pw12345678'); await o.page.fill('#join-pw2', 'pw12345678')
  await o.page.click('button[type=submit]')
  ok('Join: password set, into the club dashboard', await o.page.waitForURL(u => !u.pathname.startsWith('/club/join'), { timeout: 20000 }).then(() => true).catch(() => false), o.page.url())

  // 4. Set-up: questions first (not a board that says "You're open").
  await visit(o.page, `/admin/setup?venue=${SLUG}`)
  const first = await o.page.locator('main').innerText()
  ok('Set-up: starts with the questions, not "You\'re open"', /What are your opening hours\?/.test(first) && !/You're open/.test(first), first.slice(0, 200).replace(/\s+/g, ' '))
  await o.page.getByRole('button', { name: 'Save and continue' }).first().click(); await o.page.waitForTimeout(1500)
  ok('Set-up: then courts and prices, to check before opening', /Courts and prices/.test(await o.page.locator('main').innerText()))
  await o.page.getByRole('button', { name: 'Continue', exact: true }).first().click(); await o.page.waitForTimeout(1200)
  const ready = await o.page.locator('main').innerText()
  ok('Set-up: then "Ready to open?", saying 1 person is waiting', /Ready to open\?/.test(ready) && /1 person is waiting/.test(await o.page.innerText('[data-testid=listing-soon]').catch(() => '')), ready.slice(0, 300).replace(/\s+/g, ' '))
  ok('Players: still coming soon, nothing to book', state().startsWith('soon|false'))

  const SHOTS = process.env.SHOTS // a folder: pictures of the owner's screens, for a person to look at
  if (SHOTS) { await o.page.locator('[data-testid=listing-soon]').scrollIntoViewIfNeeded(); await o.page.screenshot({ path: `${SHOTS}/new-club-ready.png` }) }
  // 5. Open: live, and the person waiting is told.
  await o.page.getByRole('switch', { name: 'Open for booking' }).first().click()
  const toast = await o.page.getByText(/is open! We've told the 1 person waiting/).first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false)
  if (SHOTS) await o.page.screenshot({ path: `${SHOTS}/new-club-opened.png` })
  ok('Open: the club is live and open for booking', state().startsWith('live|true'), state())
  ok('…and the owner is told the person waiting has been emailed', toast)
  await o.page.waitForTimeout(900) // let the message finish sliding in
  const pop = await o.page.evaluate(() => {
    const t = [...document.querySelectorAll('[role=status]')].find(e => /is open!/.test(e.textContent))?.getBoundingClientRect()
    const bar = document.querySelector('[data-testid=tab-bar]')?.getBoundingClientRect()
    return t && bar ? { bottom: Math.round(t.bottom), barTop: Math.round(bar.top), left: Math.round(t.left), right: Math.round(t.right), width: innerWidth } : null
  })
  ok('Phone: the pop-up message sits above the menu bar, full width', !!pop && pop.bottom <= pop.barTop && pop.left >= 0 && pop.right <= pop.width && pop.right - pop.left > pop.width * 0.6, JSON.stringify(pop))
  const told = fs.readdirSync('/tmp/padelmate-outbox').map(f => JSON.parse(fs.readFileSync(`/tmp/padelmate-outbox/${f}`, 'utf8'))).some(m => m.to === FAN)
  ok('…and they were', told && sql(`select count(*) from public.club_waitlist where venue_slug = '${SLUG}' and notified_at is not null`) === '1')

  // 6. Opening hours in the settings drawer: the line under the title isn't hidden behind it.
  await visit(o.page, `/admin/setup?venue=${SLUG}`)
  await o.page.click('[data-testid=setting-hours]'); await o.page.waitForTimeout(800)
  const clip = await o.page.evaluate(() => {
    const d = document.querySelector('[data-testid=settings-drawer]'); const head = d.querySelector('.sticky').getBoundingClientRect()
    const line = [...d.querySelectorAll('p')].find(p => /hours players can book/.test(p.textContent)).getBoundingClientRect()
    return { head: Math.round(head.bottom), line: Math.round(line.top) }
  })
  ok('Opening hours: the line under the title shows in full', clip.line >= clip.head, JSON.stringify(clip))

  // A club that's already live keeps going when a new owner is approved for it (tested in clubs-live).
  ok('No page errors', [g, a, o].every(x => x.errors.length === 0), [...g.errors, ...a.errors, ...o.errors].join(' | '))
} finally { clean() }
await done(b)
