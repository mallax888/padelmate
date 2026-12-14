// Every link the app puts in a notification, push or email points at a page that exists (a "/my-bookings" link once
// opened "Page not found"). Reads the source: any `${appUrl}/…`, `${getAppUrl(request)}/…`, `${origin}/…` or `url: '/…'`.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const files = []
const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(f)) files.push(p) } }
walk('app'); walk('lib')
const re = /(?:\$\{(?:appUrl|getAppUrl\(request\)|origin|base)\}|url:\s*['`])(\/[a-z][a-z0-9/.-]*)/g
const bad = []
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(re)) {
  const top = m[1].split('/')[1]
  // A page, or a file in public/ (like the ball picture the emails use).
  if (!(existsSync(join('app', top)) || existsSync(join('app', '(app)', top)) || existsSync(join('public', top)))) bad.push(`${f}: ${m[1]}`)
}
console.log(bad.length ? 'FAIL links to missing pages:\n' + bad.join('\n') : 'PASS every notification and email link opens a real page')
console.log(`\n${bad.length ? 0 : 1} passed, ${bad.length ? 1 : 0} failed`)
process.exit(bad.length ? 1 : 0)
