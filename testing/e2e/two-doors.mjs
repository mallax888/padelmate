// Two doors and the owner's set-up: the front page has Player and Club owner doors that open (no Manager door);
// the owner answers "who runs the club?", invites a manager and sees their part done; the app opens on Today for an
// owner at the desk; a manager adds, invites and removes managers (never owners, never money) and sets prices, and the
// owner gets a note each time.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'

const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const V = 'auckland-takapuna'
const post = (page, url, body) => page.evaluate(async ([u, b]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => ({})) } }, [url, body])
const notes = type => Number(sql(`select count(*) from notifications where user_id = '${PEOPLE.ben.id}' and type = '${type}'`))

const court = sql(`select id || '|' || price_per_hour || '|' || coalesce(price_per_hour_peak::text, '') from courts where venue_slug = '${V}' and name = 'Court 1'`).split('|')
const benWas = sql(`select role || '|' || coalesce(managed_venue_slug, '') from profiles where id = '${PEOPLE.ben.id}'`).split('|')
const cleanup = () => {
  sql(`update venue_settings set run_by = null where venue_slug = '${V}'`)
  sql(`update profiles set role = 'staff', managed_venue_slug = '${V}' where id = '${PEOPLE.desk.id}'`)
  sql(`update profiles set role = 'member', managed_venue_slug = null, managed_country = null where id = '${PEOPLE.cara.id}'`)
  sql(`update profiles set role = '${benWas[0]}', managed_venue_slug = ${benWas[1] ? `'${benWas[1]}'` : 'null'} where id = '${PEOPLE.ben.id}'`)
  sql(`delete from notifications where type in ('team_change', 'price_change')`)
  sql(`delete from team_invites where email like '%@doors.test'`)
  sql(`update courts set price_per_hour = ${court[1]}, price_per_hour_peak = ${court[2] || 'null'} where id = '${court[0]}'`)
}
cleanup()
const browser = await chromium.launch()
try {
  // 1. Front page: two doors that open.
  const a = await open(browser, null)
  const v = await visit(a.page, '/')
  ok('front page has a Player door and a Club owner door', await a.page.locator('[data-testid=door-player]').count() === 1 && await a.page.locator('[data-testid=door-owner]').count() === 1 && !v.wide)
  ok('there is no Manager door (staff use their invite or log in)', !/door-manager/.test(v.html) && await a.page.locator('[data-testid=staff-line] a[href="/club/login"]').count() === 1)
  await a.page.click('[data-testid=door-owner]')
  ok('the owner door opens with its main button', await a.page.locator('[data-testid=door-open-owner]').isVisible() && await a.page.locator('[data-testid=door-open-owner] [data-testid=door-go-owner]').getAttribute('href') === '/club')
  ok('only one opened panel shows on a computer', await a.page.locator('[data-testid=door-open-owner-phone]').count() === 0 || !(await a.page.locator('[data-testid=door-open-owner-phone]').isVisible()))
  await a.page.click('[data-testid=door-player]')
  ok('switching doors opens the player one', await a.page.locator('[data-testid=door-open-player] [data-testid=door-go-player]').getAttribute('href') === '/auth/signup')
  await a.ctx.close()
  const ph = await open(browser, null, { viewport: { width: 390, height: 844 } })
  await visit(ph.page, '/')
  await ph.page.click('[data-testid=door-player]')
  ok('on a phone the door opens in place, with no sideways scroll', await ph.page.locator('[data-testid=door-open-player-phone]').isVisible() && !(await ph.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)))
  await ph.ctx.close()

  // 2. The owner's set-up: "I do" opens the app on Today.
  const o = await open(browser, 'owner')
  await visit(o.page, `/admin/welcome?venue=${V}`)
  ok('the set-up asks who runs the club', await o.page.locator('[data-testid=run-by-me]').count() === 1 && await o.page.locator('[data-testid=welcome-continue]').isDisabled())
  await o.page.click('[data-testid=run-by-me]'); await o.page.click('[data-testid=welcome-continue]')
  await o.page.waitForURL(u => u.pathname === '/admin/today', { timeout: 15000 }).catch(() => {})
  ok('"I do" saves and opens Today', sql(`select run_by from venue_settings where venue_slug = '${V}'`) === 'me' && new URL(o.page.url()).pathname === '/admin/today', o.page.url())
  const fresh = await open(browser, 'owner')
  // "Always open where I left off" on (the cover page otherwise comes first), and no side picked yet on this device.
  await fresh.ctx.addCookies([{ name: 'pc_cover_skip', value: '1', url: BASE }])
  await fresh.ctx.clearCookies({ name: 'pc_view' }).catch(() => {})
  await fresh.page.goto(BASE + '/'); await fresh.page.waitForLoadState('networkidle')
  ok('on a new device, an owner at the desk opens on Today', new URL(fresh.page.url()).pathname === '/admin/today', fresh.page.url())
  await fresh.ctx.close()

  // 3. "My manager does", with no manager yet: invite one.
  sql(`update profiles set managed_venue_slug = null where id = '${PEOPLE.desk.id}'`)
  await visit(o.page, `/admin/welcome?venue=${V}`)
  await o.page.click('[data-testid=run-by-manager]'); await o.page.click('[data-testid=welcome-continue]')
  await o.page.locator('[data-testid=welcome-email]').waitFor({ timeout: 10000 }).catch(() => {})
  ok('the next step is inviting the manager', await o.page.locator('[data-testid=owner-welcome]').getAttribute('data-step') === 'manager')
  await o.page.fill('[data-testid=welcome-email]', 'sam@doors.test'); await o.page.click('[data-testid=welcome-invite]')
  await o.page.locator('[data-testid=welcome-invited]').waitFor({ timeout: 10000 }).catch(() => {})
  ok('the invite is sent as a manager for the club', sql(`select role || '|' || managed_venue_slug from team_invites where email = 'sam@doors.test' and cancelled_at is null`) === `staff|${V}`)
  await o.page.click('[data-testid=welcome-next]')
  await o.page.waitForURL(u => u.pathname === '/admin/money', { timeout: 15000 }).catch(() => {})
  ok('then the owner lands on Money', new URL(o.page.url()).pathname === '/admin/money' && sql(`select run_by from venue_settings where venue_slug = '${V}'`) === 'manager')
  ok("Money shows the owner's part as done", await o.page.locator('[data-testid=start-yours-done]').count() === 1 && await o.page.locator('[data-testid=start-manager]').innerText().then(t => /invited/i.test(t)))
  sql(`update profiles set managed_venue_slug = '${V}' where id = '${PEOPLE.desk.id}'`)
  await visit(o.page, `/admin/money?venue=${V}`)
  ok("once the manager is on the team, the card names them", /Dan is setting up/.test(await o.page.locator('[data-testid=start-theirs-title]').innerText().catch(() => '')))
  await o.ctx.close()

  // 4. A manager runs the team: managers only, and the owner gets a note.
  sql(`update profiles set role = 'admin', managed_venue_slug = '${V}' where id = '${PEOPLE.ben.id}'`) // Ben owns the club
  const d = await open(browser, 'desk')
  const tv = await visit(d.page, '/admin/team')
  ok('a manager can open Team', tv.status === 200 && new URL(d.page.url()).pathname === '/admin/team' && await d.page.locator('[data-testid=invite-money-note]').count() === 1)
  ok('a manager sees the owner, locked', await d.page.locator('[data-testid=owner-locked]').count() >= 1)
  const inv = await post(d.page, '/api/admin/team/invite', { email: 'jo@doors.test', role: 'staff', scope: { kind: 'club', venueSlug: V } })
  ok('a manager can invite a manager', inv.status === 200, JSON.stringify(inv))
  ok('…and the owner gets a note', notes('team_change') === 1)
  const asOwner = await post(d.page, '/api/admin/team/invite', { email: 'boss@doors.test', role: 'admin', scope: { kind: 'club', venueSlug: V } })
  ok('a manager cannot invite an owner', asOwner.status === 403)
  const add = await post(d.page, '/api/admin/team', { action: 'add', userId: PEOPLE.cara.id, role: 'staff', scope: { kind: 'club', venueSlug: V } })
  ok('a manager can add a player as a manager', add.status === 200 && sql(`select role from profiles where id = '${PEOPLE.cara.id}'`) === 'staff', JSON.stringify(add))
  const promote = await post(d.page, '/api/admin/team', { action: 'update', userId: PEOPLE.cara.id, role: 'admin', scope: { kind: 'club', venueSlug: V } })
  ok('a manager cannot make anyone an owner', promote.status === 403)
  const touchOwner = await post(d.page, '/api/admin/team', { action: 'remove', userId: PEOPLE.ben.id })
  ok('a manager cannot remove an owner', touchOwner.status === 403 && sql(`select role from profiles where id = '${PEOPLE.ben.id}'`) === 'admin')
  const money = await post(d.page, '/api/admin/team/money', { userId: PEOPLE.cara.id, on: true })
  ok('a manager cannot switch money on for anyone', money.status === 403)
  const rm = await post(d.page, '/api/admin/team', { action: 'remove', userId: PEOPLE.cara.id })
  ok('a manager can remove a manager', rm.status === 200 && sql(`select role from profiles where id = '${PEOPLE.cara.id}'`) === 'member')
  ok('the owner got a note for each team change', notes('team_change') === 3, String(notes('team_change')))

  // 5. A manager sets prices; the owner gets a note.
  await visit(d.page, `/admin/setup?venue=${V}`)
  await d.page.locator('[data-testid=court-row]').first().click()
  ok('a court opens with price boxes for a manager', await d.page.locator('[data-testid=court-price]').count() === 1)
  await d.page.keyboard.press('Escape')
  const pr = await post(d.page, '/api/admin/courts/edit', { courtId: court[0], pricePerHour: 75, pricePerHourPeak: 90 })
  ok('a manager can change a court price', pr.status === 200 && sql(`select price_per_hour || '|' || price_per_hour_peak from courts where id = '${court[0]}'`) === '75.00|90.00', JSON.stringify(pr))
  ok('…and the owner gets a note with the new price', notes('price_change') === 1 && /\$75\.00/.test(sql(`select message from notifications where user_id = '${PEOPLE.ben.id}' and type = 'price_change'`)))
  await d.ctx.close()
} finally {
  cleanup()
}
await done(browser)
