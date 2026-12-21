// A mistyped address: a full stop on the end ("/tv.") or capitals ("/TV") still opens the page.
import { chromium, ok, done, BASE } from './kit.mjs'
const b = await chromium.launch()
const p = await (await b.newContext()).newPage()
for (const [typed, want] of [['/tv.', '/tv'], ['/TV', '/tv'], ['/tv,', '/tv']]) {
  await p.goto(BASE + typed); await p.waitForURL(u => new URL(u).pathname === want, { timeout: 8000 }).catch(() => {})
  ok(`"${typed}" opens ${want}`, new URL(p.url()).pathname === want && await p.locator('[data-testid=tv-code-page]').count() === 1)
}
await p.goto(BASE + '/no-such-page'); await p.waitForTimeout(1500)
ok('A real wrong address still says Page not found', /couldn.t find that page/i.test(await p.content()) && new URL(p.url()).pathname === '/no-such-page')
await done(b)
