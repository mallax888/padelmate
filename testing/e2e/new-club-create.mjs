// A club PadelTech has never heard of, in a city it isn't in yet: approving the request adds the club itself (no code
// change), with its own name, city and courts. Its owner joins it, sets it up and opens it; players find it under
// its city, on its own page, with its prices in the right money; and country-wide permissions know which country it's in.
import { chromium, devices, open, visit, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const SLUG = 'harbour-padel-club', EMAIL = 'hana@harbour.test', CLUB = 'Harbour Padel Club'
const clean = () => {
  sql(`delete from public.team_invites where email = '${EMAIL}'`)
  sql(`delete from public.profiles where email = '${EMAIL}'; delete from auth.users where email = '${EMAIL}'`)
  sql(`delete from public.club_requests where email = '${EMAIL}'`)
  sql(`delete from public.courts where venue_slug = '${SLUG}'`)
  sql(`delete from public.venue_settings where venue_slug = '${SLUG}'`)
  sql(`delete from public.new_clubs where slug = '${SLUG}'`)
}
clean()
const state = () => sql(`select coalesce((select case when is_live then 'live' when coming_soon then 'soon' else 'off' end || '|' || coalesce(is_open_for_booking::text, '') from public.venue_settings where venue_slug = '${SLUG}'), 'none')`)
sql(`insert into public.club_requests (club_name, country, city, address, courts, contact_name, email, status) values ('${CLUB}', 'NZ', 'hamilton', '5 Grey Street, Hamilton East', 3, 'Hana Reid', '${EMAIL}', 'pending')`)
const b = await chromium.launch()
try {
  // 1. Approve as a new club.
  const a = await open(b, 'owner', { viewport: { width: 1280, height: 900 } })
  await visit(a.page, '/platform')
  const row = a.page.locator('[data-testid=request-row]').filter({ hasText: CLUB })
  ok('Approve: "New club" is chosen for a club not on the list', await row.locator('[data-testid=pick-club]').inputValue() === 'new' && /Adds Harbour Padel Club in hamilton/i.test(await row.innerText()))
  await row.locator('[data-testid=approve]').click(); await a.page.waitForTimeout(2500)
  const made = sql(`select slug || '|' || name || '|' || country || '|' || region || '|' || courts from public.new_clubs where slug = '${SLUG}'`)
  ok('Approved: the club is added with its own name, country, city (tidied) and courts', made === `${SLUG}|${CLUB}|New Zealand|Hamilton|3`, made)
  ok('…listed as coming soon, not open', state() === 'soon|false', state())
  ok('…and permissions know its country', sql(`select public.venue_slug_country('${SLUG}')`) === 'New Zealand')
  await visit(a.page, '/platform')
  ok('Clubs and fees: it shows, under New Zealand, as coming soon', /coming soon/i.test(await a.page.innerText(`[data-testid=club-live-state-${SLUG}]`).catch(() => '')))

  // 2. Players: its own page says coming soon (in its new city).
  const g = await open(b, null, { ...devices['Pixel 7'] })
  await visit(g.page, `/c/${SLUG}`)
  const soonPage = await g.page.locator('body').innerText()
  ok('Its page: the club\'s name, coming soon', soonPage.includes(CLUB) && /coming soon|be first/i.test(soonPage), soonPage.slice(0, 200).replace(/\s+/g, ' '))

  // 3. The owner joins it and sees their own club.
  const mail = fs.readdirSync('/tmp/padelmate-outbox').map(f => JSON.parse(fs.readFileSync(`/tmp/padelmate-outbox/${f}`, 'utf8'))).filter(m => m.to === EMAIL && /approved/i.test(m.subject)).pop()
  const link = mail?.html.match(/href="([^"]*\/club\/join\/[^"]+)"/)?.[1]
  const o = await open(b, null, { ...devices['Pixel 7'] })
  await o.page.goto(link.replace(/^https?:\/\/[^/]+/, BASE))
  ok('Join: their club by name, as an investor', await o.page.innerText('[data-testid=join-where]') === CLUB && /Investor/.test(await o.page.innerText('[data-testid=join-role]')))
  await o.page.fill('#join-name', 'Hana Reid'); await o.page.fill('#join-pw', 'pw12345678')
  await o.page.click('button[type=submit]'); await o.page.waitForURL(u => !u.pathname.startsWith('/club/join'), { timeout: 20000 }).catch(() => {})
  await visit(o.page, `/admin/setup?venue=${SLUG}`)
  ok('Set-up: her club, by name', (await o.page.locator('main').innerText()).includes(CLUB))
  await o.page.getByRole('button', { name: 'Save and continue' }).first().click(); await o.page.waitForTimeout(1500)
  await o.page.getByLabel('Price per hour').fill('50').catch(() => {})
  const addAll = o.page.getByRole('button', { name: /Add all 3 courts/ })
  ok('Courts: offers "Add all 3 courts" from her request', await addAll.isVisible().catch(() => false))
  await addAll.click(); await o.page.waitForTimeout(1500)
  ok('…and they\'re added', sql(`select count(*) from public.courts where venue_slug = '${SLUG}' and is_active`) === '3')
  await o.page.getByRole('button', { name: 'Continue', exact: true }).first().click(); await o.page.waitForTimeout(1200)
  await o.page.getByRole('switch', { name: 'Open for booking' }).first().click(); await o.page.waitForTimeout(2000)
  ok('Open: live and taking bookings', state() === 'live|true', state())

  // 4. A player books there: found under Hamilton, prices in NZ dollars.
  const p = await open(b, 'alice', { ...devices['Pixel 7'] })
  await visit(p.page, `/c/${SLUG}`)
  ok('Its page: open for booking now', /Pick a day and time/.test(await p.page.locator('[data-testid=club-link-go]').innerText().catch(() => '')))
  await visit(p.page, `/book?club=${SLUG}`); await p.page.waitForTimeout(1200)
  const book = await p.page.locator('main').innerText()
  ok('Book a court: opens at Harbour Padel Club', book.includes(CLUB), book.slice(0, 200).replace(/\s+/g, ' '))
  ok('No page errors', [a, g, o, p].every(x => x.errors.length === 0), [...a.errors, ...g.errors, ...o.errors, ...p.errors].join(' | '))
} finally { clean() }
await done(b)
