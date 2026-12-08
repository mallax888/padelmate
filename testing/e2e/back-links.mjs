// Every way in (player log in, sign up, forgot and reset password, start a club, club log in, a club invite) has a
// Back link above the form, in the top half of the screen (no scrolling), on a computer and a phone, and it goes
// somewhere sensible.
import { chromium, devices, ok, done, BASE } from './kit.mjs'
const WANT = { '/auth/login': '/', '/auth/signup': '/', '/auth/forgot-password': '/auth/login', '/auth/reset-password': '/auth/login', '/club': '/', '/club/login': '/', '/club/join/t_nope': '/' }
const b = await chromium.launch()
for (const [opts, label] of [[{ viewport: { width: 1440, height: 900 } }, 'computer'], [{ ...devices['Pixel 7'] }, 'phone']]) {
  const c = await b.newContext(opts); const p = await c.newPage()
  const bad = []
  for (const [path, href] of Object.entries(WANT)) {
    await p.goto(BASE + path, { waitUntil: 'networkidle' })
    const back = p.locator('[data-testid=auth-back], [data-testid=club-back]').first()
    const box = await back.boundingBox().catch(() => null)
    if (!box || !(await back.isVisible()) || await back.getAttribute('href') !== href || box.y > (p.viewportSize()?.height ?? 800) * 0.5) bad.push(`${path}: ${box ? `${await back.getAttribute('href')} at ${Math.round(box.y)}` : 'none'}`)
  }
  ok(`Every way in has Back above the form (${label})`, bad.length === 0, bad.join('; '))
  await c.close()
}
await done(b)
