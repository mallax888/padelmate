// Import players from a spreadsheet: a wrong email can be typed right without its box vanishing, and bringing in the same
// list again (with people who were linked last time) adds only the new ones.
import { chromium, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim(), V = 'auckland-takapuna'
const clean = () => sql(`delete from club_contacts where venue_slug = '${V}' and (email like '%@list.test' or email like '%list.test.nz' or email = '${PEOPLE.alice.email}')`)
const file = (name, rows) => { const p = `/tmp/${name}`; writeFileSync(p, 'First name,Last name,Email,Last visit\n' + rows.join('\n') + '\n'); return p }
const ONE = ['Mia,Ross,mia@list.test,2026-11-02', 'Tom,Hale,tom@list.test,', 'Jo,Kerr,jo.kerr@list,2026-10-10', `Alice,Booker,${PEOPLE.alice.email},2026-12-20`]
clean(); const b = await chromium.launch(), o = await open(b, 'owner'), p = o.page
const pick = async f => { await visit(p, `/players/import?venue=${V}`); await p.setInputFiles('[data-testid=import-file]', f); await p.waitForSelector('[data-testid=import-step-check]'); await p.waitForTimeout(1500) }
try {
  await pick(file('one.csv', ONE))
  const box = p.locator('[data-testid=invalid-input]')
  ok('The wrong email is there to fix', await box.count() === 1 && await box.inputValue() === 'jo.kerr@list')
  await box.focus(); await p.keyboard.press('End'); await box.pressSequentially('.test.nz', { delay: 40 }) // "jo.kerr@list.test" is already an email on the way
  ok('Typing it right keeps the box, and says it\'s fixed', await box.count() === 1 && await box.inputValue() === 'jo.kerr@list.test.nz' && await p.locator('[data-testid=invalid-fixed]').count() === 1)
  await p.waitForTimeout(1200); await p.click('[data-testid=import-continue]'); await p.waitForSelector('[data-testid=import-step-invite]')
  ok('Saved: three to invite, Alice linked to her account', sql(`select count(*) from club_contacts where venue_slug = '${V}' and status = 'imported' and email like '%list.test%'`) === '3' && sql(`select status from club_contacts where venue_slug = '${V}' and email = '${PEOPLE.alice.email}'`) === 'joined')
  ok('…with the whole email he typed', sql(`select count(*) from club_contacts where email = 'jo.kerr@list.test.nz'`) === '1')
  sql(`update club_contacts set unsubscribed_at = now() where email = 'tom@list.test'`)
  // The same list next month, with one new person.
  await pick(file('two.csv', [...ONE.slice(0, 2), ONE[3], 'Leo,Martin,leo@list.test,2026-12-01']))
  ok('The same list again: one new, the rest already there', (await p.innerText('[data-testid=sum-ready]')).trim().startsWith('1') && /3 people are already imported/.test(await p.innerText('[data-testid=sum-already]')))
  await p.click('[data-testid=import-continue]'); await p.waitForSelector('[data-testid=import-step-invite]', { timeout: 8000 }).catch(() => {})
  ok('…saves without an error', await p.locator('[data-testid=import-step-invite]').count() === 1 && await p.locator('[data-testid=import-error]').count() === 0)
  ok('…and only the new person is added; nobody else is touched', sql(`select count(*) from club_contacts where venue_slug = '${V}' and email like '%list.test%'`) === '4' && sql(`select unsubscribed_at is not null from club_contacts where email = 'tom@list.test'`) === 't')
  // Straight to the server with someone already linked: no raw database words.
  const r = await p.evaluate(async ([v, e]) => { const x = await fetch('/api/admin/contacts/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: v, rows: [{ name: 'Alice Booker', email: e }] }) }); return { s: x.status, j: await x.json() } }, [V, PEOPLE.alice.email])
  ok('Sending someone already linked is fine: nothing to add', r.s === 200 && r.j.added === 0 && r.j.alreadyImported === 1, JSON.stringify(r))
  ok('No page errors', o.errors.length === 0, o.errors.join(' | '))
} catch (e) { ok('Ran without an error', false, String(e).slice(0, 300)) } finally { clean(); await done(b) }
