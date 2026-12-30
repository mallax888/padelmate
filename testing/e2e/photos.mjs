// Profile photos: add one from the profile (cut to a square, shrunk), it shows on the profile, the Players list and
// the top-right corner; only signed-in people can see it; the club team can remove one; nobody else can.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const clean = () => sql(`delete from profile_photos; update profiles set avatar_url = null; delete from notifications where type = 'photo_removed:/players/${PEOPLE.alice.id}'`)
clean()
const b = await chromium.launch()
const a = await open(b, 'alice', { viewport: { width: 390, height: 844 } }); const p = a.page
await visit(p, `/players/${PEOPLE.alice.id}`)
ok('Own profile: Add a photo', await p.locator('[data-testid=photo-pick]').getAttribute('aria-label') === 'Add a photo')
await p.locator('[data-testid=photo-input]').setInputFiles('public/brand/logo-dark.png')
await p.locator('[data-testid=profile-avatar][src]').waitFor({ timeout: 10000 }).catch(() => {})
const url = sql(`select coalesce(avatar_url, '') from profiles where id = '${PEOPLE.alice.id}'`)
ok('Saved as a small square JPEG', /^\/api\/photo\//.test(url) && Number(sql(`select length(data) from profile_photos where user_id = '${PEOPLE.alice.id}'`)) < 300000)
ok('…shows on the profile', await p.locator('img[data-testid=profile-avatar]').count() === 1)
const img = await p.evaluate(async u => { const r = await fetch(u); return r.status + ' ' + r.headers.get('content-type') }, url)
ok('The photo address serves a JPEG to people signed in', img === '200 image/jpeg', img)
ok('…and nothing to people who are not', (await fetch(BASE + url).then(r => r.status)) === 401)
const size = await p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); return `${i.naturalWidth}x${i.naturalHeight}` }, url)
ok('Cut to a 400 × 400 square', size === '400x400', size)
await visit(p, '/home')
ok('Shows in the top corner', await p.locator('[data-testid=me-photo]').count() >= 1)
const bad = await p.evaluate(async () => (await fetch('/api/profile/photo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: 'data:image/jpeg;base64,AAAA' }) })).status)
ok('Something that is not a photo is refused', bad === 400, String(bad))

const bn = await open(b, 'ben', { viewport: { width: 390, height: 844 } })
await visit(bn.page, '/players')
ok('Shows next to Alice on the Players list', await bn.page.locator('[data-testid=player-row]').filter({ hasText: 'Alice' }).locator('img').count() === 1)
const benDel = await bn.page.evaluate(async id => (await fetch(`/api/profile/photo?userId=${id}`, { method: 'DELETE' })).status, PEOPLE.alice.id)
ok("Another player cannot remove Alice's photo", benDel === 403 && !!sql(`select avatar_url from profiles where id = '${PEOPLE.alice.id}'`), String(benDel))

const d = await open(b, 'desk'); const dp = d.page
let plainPopUps = 0; dp.on('dialog', x => { plainPopUps++; x.dismiss() })
await visit(dp, `/players/${PEOPLE.alice.id}`)
await dp.locator('[data-testid=team-remove-photo]').click(); await dp.click('[data-testid=ask] [data-testid=sheet-action]'); await dp.waitForTimeout(1500)
ok('Removing a photo asks in the app\'s own pop-up', plainPopUps === 0)
ok('The club team can remove it, and Alice is told', sql(`select coalesce(avatar_url, 'none') from profiles where id = '${PEOPLE.alice.id}'`) === 'none'
  && sql(`select count(*) from notifications where type = 'photo_removed:/players/${PEOPLE.alice.id}' and user_id = '${PEOPLE.alice.id}'`) === '1')

await visit(p, `/players/${PEOPLE.alice.id}`)
await p.locator('[data-testid=photo-input]').setInputFiles('public/brand/logo-dark.png')
await p.locator('[data-testid=photo-pick][aria-label="Change photo"]').click({ timeout: 10000 }).catch(() => {})
await p.locator('[data-testid=photo-remove]').click(); await p.waitForTimeout(1200)
ok('Alice can remove her own photo', sql(`select coalesce(avatar_url, 'none') from profiles where id = '${PEOPLE.alice.id}'`) === 'none' && sql(`select count(*) from profile_photos`) === '0')
ok('No page errors', [a, bn, d].every(x => x.errors.length === 0), [a, bn, d].flatMap(x => x.errors).join(' | '))
clean()
await done(b)
