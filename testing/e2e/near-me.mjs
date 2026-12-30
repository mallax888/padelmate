// Clubs near you, inside Book a court: the closest first by the phone's position, in the same frame as every other step,
// and a tap opens that club (never another one). Without a position it says so and offers a city.
import { chromium, devices, open, visit, ok, done } from './kit.mjs'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim()
const Q = t => `[data-testid=${t}]`, HERE = { latitude: -36.8, longitude: 174.66 }
const km = (a, b) => { const r = x => x * Math.PI / 180, dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]), h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) }
// Where each club really is, straight from the club list.
const AT = Object.fromEntries([...readFileSync('lib/venues.ts', 'utf8').matchAll(/slug: '([a-z0-9-]+)'[\s\S]*?lat: (-?[\d.]+), lng: (-?[\d.]+)/g)].map(m => [m[1], [Number(m[2]), Number(m[3])]]))
// Two more clubs open near there, and one further off, as on the live site.
const MORE = ['auckland-albany', 'auckland-brownsbay', 'wellington']
const before = Object.fromEntries(MORE.map(c => [c, sql(`select is_live || '|' || is_open_for_booking from venue_settings where venue_slug = '${c}'`)]))
for (const c of MORE) sql(`insert into venue_settings (venue_slug, is_live, is_open_for_booking) values ('${c}', true, true) on conflict (venue_slug) do update set is_live = true, is_open_for_booking = true;
  insert into courts (name, type, venue_slug, price_per_hour, is_active, is_indoor) select 'near-me', type, '${c}', price_per_hour, true, true from courts where venue_slug = 'auckland-takapuna' order by name limit 1`)
const putBack = () => { sql(`delete from courts where name = 'near-me'`); for (const c of MORE) sql(before[c] ? `update venue_settings set is_live = ${before[c].split('|')[0]}, is_open_for_booking = ${before[c].split('|')[1]} where venue_slug = '${c}'` : `delete from venue_settings where venue_slug = '${c}'`) }
const b = await chromium.launch()
try {
const near = async p => { await visit(p, '/book'); const t = p.locator(`${Q('travelling-card')}, ${Q('near-me-button')}`).first(); if (await t.count() === 0) { await p.locator('[aria-label="Change Where"], button:has-text("Change")').first().click(); if (await p.locator(Q('other-city')).count()) await p.locator(Q('other-city')).click() } await p.locator(`${Q('travelling-card')}, ${Q('near-me-button')}`).first().click(); await p.locator(Q('near-me')).waitFor() }
const head = async (p, title, name) => { const t = await p.locator(Q('open-question')).innerText(); ok(`${name}: the same frame as the other steps: a heading, a back arrow and "1 of"`, title.test(t) && /1 of \d/.test(t) && await p.locator(`${Q('open-question')} [aria-label=Back]`).count() === 1, t.slice(0, 120)) }
for (const [name, opt] of [['Phone', devices['iPhone SE']], ['Computer', { viewport: { width: 1440, height: 900 } }]]) {
  const s = await open(b, 'alice', { ...opt, geolocation: HERE, permissions: ['geolocation'] }), p = s.page
  await near(p)
  ok(`${name}: it asks before using the location, and says it isn't saved`, /Use your location\?/.test(await p.locator(Q('near-me')).innerText()) && /don.t save it or share it/.test(await p.locator(Q('near-me')).innerText()))
  await p.click(Q('near-locate')); await p.locator(Q('near-club')).first().waitFor()
  ok(`${name}: only clubs within 25 km to start with`, (await p.locator(Q('near-club')).evaluateAll(a => a.map(e => e.dataset.club))).every(c => km([HERE.latitude, HERE.longitude], AT[c]) <= 25) && await p.locator(`${Q('near-club')}[data-club=wellington]`).count() === 0)
  if (process.env.PICS) { await p.waitForTimeout(500); console.log(`PIC|near-${name}.png|` + (await p.screenshot({ fullPage: true })).toString('base64')) }
  await head(p, /Clubs within 25 km/, name)
  await p.click(Q('show-further')); await p.waitForFunction(() => !!document.querySelector('[data-testid=near-club][data-club=wellington]'))
  const rows = await p.locator(Q('near-club')).evaluateAll(a => a.map(e => ({ club: e.dataset.club, text: e.innerText.replace(/\n+/g, ' '), km: Number((e.innerText.match(/([\d.]+)\s*km/i) ?? [])[1]) })))
  const known = rows.filter(r => AT[r.club])
  ok(`${name}: the closest club is first, and every distance is right`, known.length >= 2 && rows.every((r, i) => !i || !(r.km < rows[i - 1].km)) && known.every(r => Math.abs(r.km - km([HERE.latitude, HERE.longitude], AT[r.club])) <= Math.max(0.6, r.km * 0.01)), JSON.stringify(rows))
  ok(`${name}: no "Open for booking" on every club`, !(rows.length > 1 && rows.every(r => /Open for booking/.test(r.text))))
  ok(`${name}: nothing runs off the side`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('[data-testid=near-club] span')].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline')))
  if (name === 'Computer') ok('Computer: "Your game" beside it asks for a club', await p.locator(Q('panel-day')).innerText() === 'Pick a club.', await p.locator(Q('panel-day')).innerText())
  // The second club in the list, so "always opens the first" would be caught.
  const pick = known.filter(r => !/coming soon|closed/i.test(r.text))[1], title = (await p.locator(`${Q('near-club')}[data-club=${pick.club}]`).innerText()).split('\n').map(t => t.trim()).find(t => t && !/^[\d.,]+$|^km$|^Your club$/i.test(t))
  await p.locator(`${Q('near-club')}[data-club=${pick.club}]`).click(); await p.locator(Q('near-me')).waitFor({ state: 'detached' })
  const step = await p.locator(Q('book-column')).innerText()
  ok(`${name}: tapping a club opens that club, on "When?"`, step.includes(title) && /When\?/.test(step), `${title} | ${step.slice(0, 200).replace(/\n/g, ' ')}`)
  await near(p); await p.locator(`${Q('open-question')} [aria-label=Back]`).click()
  ok(`${name}: the back arrow goes back to booking`, await p.locator(Q('near-me')).count() === 0 && await p.locator(Q('open-question')).count() === 1)
  ok(`${name}: no page errors`, s.errors.length === 0, s.errors.join(' | '))
}
const no = await open(b, 'alice', devices['iPhone SE']), q = no.page
await q.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_, bad) => bad({ code: 1 }) })
await near(q); await q.click(Q('near-locate')); await q.getByText('get your location').waitFor()
await q.click(Q('near-city')); await q.locator(Q('near-me')).waitFor({ state: 'detached' })
ok('Location refused: it says so, and "Pick a city instead" opens the cities', /Choose a city/.test(await q.locator(Q('open-question')).innerText()), (await q.locator(Q('open-question')).innerText()).slice(0, 120))
} finally { putBack() }
await done(b)
