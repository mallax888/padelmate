// A tournament from start to finish: the owner sets up an Americano through the step-by-step form, a player enters
// their own score, the owner runs the remaining rounds, and it finishes with a winner and a medal table.
import { chromium, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
const o = await open(b, 'owner'); const p = o.page
await visit(p, '/tournaments/new')
await p.click('[data-testid=court-tak-1]'); await p.click('[data-testid=flow-continue]')
await p.fill('[data-testid=expected]', '4'); await p.fill('[data-testid=minutes]', '60'); await p.click('[data-testid=goal-social]'); await p.click('[data-testid=flow-continue]')
ok('Setup: recommends formats that fit the time', await p.locator('[data-testid^=rec-]').count() >= 1 && /Fits your 1 h/.test(await p.content()))
await p.click('[data-testid=rec-americano]'); await p.click('[data-testid=flow-continue]')
await p.fill('[data-testid=name]', 'Friday Americano'); await p.fill('[data-testid=rounds]', '3'); await p.click('[data-testid=flow-continue]')
for (const n of ['Alice Booker', 'Ben Friend', 'Cara Other', 'Olivia Owner']) await p.getByRole('button', { name: n, exact: true }).click()
await p.click('[data-testid=create-tournament]')
await p.waitForURL(/tournaments\/[0-9a-f-]{36}/, { timeout: 20000 }); await p.waitForLoadState('networkidle')
const url = new URL(p.url()).pathname
ok('Setup: tournament created with 4 players', /Friday Americano/.test(await p.content()) && /4 players/.test(await p.content()))
await p.click('[data-testid=generate]'); await p.waitForTimeout(1500)
ok('Round 1: one match on court 1', await p.locator('[data-testid=to-play] [data-testid=score-open]').count() === 1)

// A player in the match enters the score themselves.
const a = await open(b, 'alice')
await visit(a.page, url)
ok('Alice: sees her match at the top', await a.page.isVisible('[data-testid=your-match]'))
ok("Alice: can't run the tournament", await a.page.locator('[data-testid=generate]').count() === 0)
await a.page.click('[data-testid=score-type]'); await a.page.fill('[data-testid=input-1]', '13'); await a.page.click('[data-testid=sheet-action]')
ok('Alice: one score missing is caught before saving', /Enter both scores/.test(await a.page.innerText('[data-testid=score-sheet]')))
await a.page.fill('[data-testid=input-2]', '8'); await a.page.click('[data-testid=sheet-action]'); await a.page.waitForTimeout(1500)
await a.page.reload(); await a.page.waitForLoadState('networkidle')
ok('Alice: her score is saved', /13/.test(await a.page.innerText('[data-testid=results]').catch(() => '')))
ok('…and round 2 is drawn by itself (live scoring is on)', /round 2/i.test(await a.page.innerText('[data-testid=to-play]').catch(() => '')))
ok('Alice: no page errors', a.errors.length === 0, a.errors.join(' | '))
await a.ctx.close()

// The owner scores rounds 2 and 3; each next round appears by itself.
await visit(p, url)
ok("Owner: sees Alice's score", /13/.test(await p.innerText('[data-testid=results]')))
for (let r = 2; r <= 3; r++) {
  await visit(p, url)
  await p.locator('[data-testid=to-play] [data-testid=score-open]').first().click(); await p.fill('[data-testid=input-1]', '12'); await p.fill('[data-testid=input-2]', '9')
  await p.click('[data-testid=sheet-action]'); await p.waitForTimeout(1500)
}
await visit(p, url)
ok('Finished: shown as finished, 3 of 3 played', /finished/i.test(await p.innerText('[data-testid=status]')) && /3 of 3 matches played/i.test(await p.innerText('main, body')))
ok('Finished: winner named', await p.isVisible('[data-testid=champion]'))
const rows = p.locator('[data-testid=leader-row]')
ok('Finished: leaderboard has all 4 players, medals for the top 3', await rows.count() === 4 && await p.locator('[data-testid=leader-row] [data-medal]').count() === 3)
const pts = await rows.evaluateAll(rs => rs.map(r => Number((r.innerText.match(/(\d+)\s*$/) ?? [])[1])))
ok('Finished: leaderboard in points order', pts.every((v, i) => i === 0 || v <= pts[i - 1]), pts.join(','))
ok('Owner: no page errors', o.errors.length === 0, o.errors.join(' | '))
await visit(p, '/tournaments')
ok('Tournaments list: shows it under finished', /Friday Americano/.test(await p.content()))
await done(b)
