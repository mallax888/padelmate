// Team on a phone: the people first, then one button. It asks how: email an invite to someone new, or find someone who
// already has an account. Invites still waiting are listed with the team. A computer keeps its two columns.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), Q = t => `[data-testid=${t}]`
const { cara } = PEOPLE, MAIL = 'sam@team-phone.test', wipe = () => sql(`delete from team_invites where email = '${MAIL}'; set session_replication_role = replica; update profiles set role = 'member', managed_venue_slug = null where id = '${cara.id}'`), was = sql(`select role from profiles where id = '${cara.id}'`)
const SE = { ...devices['iPhone SE'], viewport: { width: 375, height: process.env.PICS ? 860 : 667 }, colorScheme: 'dark' }, pic = async (p, n) => { if (process.env.PICS) { await p.waitForTimeout(700); console.log(`PIC|${n}|` + (await p.screenshot()).toString('base64')) } }
const b = await chromium.launch(), until = async (f, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
wipe(); if (was !== 'member') sql(`set session_replication_role = replica; update profiles set role = '${was}' where id = '${cara.id}'`)
try {
  const s = await open(b, 'owner', SE), p = s.page; await visit(p, '/admin/team'); const phone = p.locator(Q('team-phone')); await phone.waitFor()
  const order = await phone.evaluate(e => { const t = e.innerText; return [t.indexOf('Olivia'), t.indexOf('Dan'), t.indexOf('+ Add someone')] })
  ok('Your team comes first, then one button to add someone', order[0] >= 0 && order[0] < order[1] && order[1] < order[2], order.join()); await pic(p, '1-team.png')
  ok('…the only lime button, with no form in the way', await p.locator('main .btn-main-lime:visible').count() === 1 && await p.locator(`${Q('invite-team')}:visible`).count() === 0)
  const dan = phone.locator('button', { hasText: 'Dan' }).first(); ok('…and you can read whether a manager sees the money', /Sees the money|No money/.test(await dan.innerText()) && await dan.locator('span').evaluateAll(e => e.every(x => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).textOverflow !== 'ellipsis')), await dan.innerText())

  await p.click(Q('team-add-someone')); await p.locator(Q('team-way')).waitFor(); const ways = await p.locator(Q('team-way')).innerText()
  ok('It asks how: email an invite, or find them by name', /Email them an invite/.test(ways) && /Find them by name/.test(ways), ways.replace(/\n/g, ' ')); await pic(p, '2-ways.png')
  await p.click(Q('way-invite')); const inv = p.locator(Q('invite-sheet')); await inv.waitFor(); await pic(p, '3-invite.png')
  ok('Email an invite: who they are, their club and Send invite, all on an iPhone SE', await inv.locator('input[type=email]').isVisible() && await inv.locator(Q('invite-role-admin')).isVisible() && /Send invite/.test(await inv.locator(Q('sheet-action')).innerText()) && await inv.evaluate(e => e.scrollWidth <= e.clientWidth + 1))
  await inv.locator(Q('sheet-action')).click(); await p.waitForTimeout(400); ok('…with no email it asks for one, and sends nothing', await inv.locator('input[type=email]').evaluate(e => !e.validity.valid) && sql(`select count(*) from team_invites where email = '${MAIL}'`) === '0')
  await inv.locator('input[type=email]').fill(MAIL); await inv.locator(Q('sheet-action')).click(); await inv.locator(Q('invite-sent')).waitFor({ timeout: 10000 }).catch(() => {})
  ok('…sent: it says so, and the invite is for a manager of that club', /sam@team-phone\.test/.test(await inv.innerText()) && sql(`select role || ' ' || managed_venue_slug from team_invites where email = '${MAIL}'`).startsWith('staff auckland-takapuna'), sql(`select role || ' ' || managed_venue_slug from team_invites where email = '${MAIL}'`))
  await inv.getByText('Done').click(); const wait = phone.locator(Q('pending-invite')); await wait.first().waitFor({ timeout: 10000 }).catch(() => {})
  ok('The team shows who’s invited but not in yet, with Copy link, Resend and Cancel', await wait.count() === 1 && /Manager.*expires in \d+ days/s.test(await wait.innerText()) && await wait.getByRole('button').count() === 3, await wait.innerText().catch(() => '')); await pic(p, '4-waiting.png')
  await wait.locator(Q('cancel-invite')).click(); ok('…Cancel takes it away', await until(async () => await wait.count() === 0) && sql(`select cancelled_at is not null from team_invites where email = '${MAIL}'`) === 't')

  await p.click(Q('team-add-someone')); await p.click(Q('way-find')); const add = p.locator(Q('team-add')); await add.locator('input').fill('cara'); await add.locator(Q('team-found')).first().click({ timeout: 8000 }); await add.locator(Q('sheet-action')).click()
  ok('Find by name: a player with an account joins as a manager', await until(() => sql(`select role from profiles where id = '${cara.id}'`) === 'staff') && await until(async () => /Cara/.test(await phone.innerText())), sql(`select role from profiles where id = '${cara.id}'`))
  await visit(p, '/admin/team?add=1'); ok('Coming from "Invite your team": it asks how straight away', await p.locator(Q('team-way')).waitFor({ timeout: 6000 }).then(() => true).catch(() => false))

  const m = await open(b, 'desk', SE); await visit(m.page, '/admin/team'); await m.page.click(Q('team-add-someone')); await m.page.click(Q('way-invite')); const mi = m.page.locator(Q('invite-sheet')); await mi.waitFor()
  ok('A manager can invite a manager, never an investor, and is told about the money', await mi.locator(Q('invite-role-admin')).count() === 0 && await mi.locator(Q('invite-money-note')).isVisible() && /Invite a manager/.test(await mi.innerText()))
  const d = await open(b, 'owner', { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' }); await visit(d.page, '/admin/team?add=1'); await d.page.waitForTimeout(600)
  ok('A computer keeps its two columns, with the invite form beside the team', await d.page.locator(`${Q('invite-team')}:visible`).count() === 1 && await d.page.locator(`${Q('team-everyone')}:visible`).count() === 1 && await d.page.locator(Q('team-way')).count() === 0); await pic(d.page, '5-pc.png')
  ok('No page errors', [s, m, d].every(x => x.errors.length === 0), [s, m, d].flatMap(x => x.errors).join(' | '))
} finally { wipe(); sql(`set session_replication_role = replica; update profiles set role = '${was}' where id = '${cara.id}'`) }
await done(b)
