// A button that can't be used yet says why when tapped, instead of doing nothing (lib/why.ts).
import { chromium, devices, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
const says = async (page, sel, re) => {
  await page.locator(sel).first().click({ force: true })
  const t = await page.locator('[role=status]').filter({ hasText: re }).first().waitFor({ timeout: 4000 }).then(() => true).catch(() => false)
  return t
}
const o = await open(b, 'owner', devices['iPhone SE']); const p = o.page
await visit(p, '/tournaments/new')
ok('New tournament: Continue before a court says to pick one', await says(p, '[data-testid=flow-continue]', /Pick at least one court/))
ok('…and it looks greyed out', (await p.locator('[data-testid=flow-continue]').getAttribute('aria-disabled')) === 'true')
await p.click('[data-testid=court-tak-1]')
ok('…once a court is picked it works', (await p.locator('[data-testid=flow-continue]').getAttribute('aria-disabled')) === null)
await visit(p, '/leagues/new')
ok('New league: Open sign-ups without a name says so', await says(p, '[data-testid=league-save]', /Give the league a name/))
await o.ctx.close()
const a = await open(b, 'alice', devices['iPhone SE']); const ap = a.page
await visit(ap, '/find-a-game/me')
ok('Find me a game: the button before a time says to tap one', await says(ap, '[data-testid=fmg-go]', /Tap at least one time|Pick at least one club/))
await done(b)
