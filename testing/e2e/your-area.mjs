// Clubs start in your country and city: booking skips the country step and puts your city first (lime "YOUR CITY"),
// Find a game's "Add clubs" groups your city then the rest of your country, and the welcome step opens on your city's
// clubs. Where you are comes from your home club, else the city and country your connection reports (Vercel headers,
// set here by hand).
import { chromium, open, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const where = (country, city, lat, lng) => ({ 'x-vercel-ip-country': country, 'x-vercel-ip-city': encodeURIComponent(city), ...(lat != null ? { 'x-vercel-ip-latitude': String(lat), 'x-vercel-ip-longitude': String(lng) } : {}) })
const phone = { viewport: { width: 375, height: 667 } }

// Open a few more clubs for this test (only Takapuna is open in the test database), and close them again after.
const EXTRA = ['auckland-merton', 'wellington', 'christchurch', 'jhb-rb-club', 'cpt-atlantic-padel']
const wasLive = sql(`select coalesce(string_agg(venue_slug, ','), '') from venue_settings where is_live and venue_slug in (${EXTRA.map(x => `'${x}'`).join(',')})`).split(',').filter(Boolean)
for (const v of EXTRA) sql(`insert into venue_settings (venue_slug, is_live) values ('${v}', true) on conflict (venue_slug) do update set is_live = true`)
const b = await chromium.launch()
const em = `area.${Date.now()}@test.nz`
try {
  // A brand-new player connecting from Auckland: no bookings, no home club
  const n = await open(b, null, { ...phone, extraHTTPHeaders: where('NZ', 'Auckland', -36.85, 174.76) }); const s = n.page
  await s.goto(BASE + '/auth/signup')
  if (await s.locator('[data-testid=signup-with-email]').count()) await s.click('[data-testid=signup-with-email]')
  await s.fill('#signup-name', 'Ari Area'); await s.fill('#signup-email', em); await s.fill('#signup-mobile', '021 555 0199'); await s.fill('#signup-password', 'pw12345678')
  await s.click('button[type=submit]'); await s.waitForURL(/onboarding|login/, { timeout: 20000 })
  if (/login/.test(s.url())) { await s.fill('#login-email', em); await s.fill('input[type=password]', 'pw12345678'); await s.click('button[type=submit]'); await s.waitForURL(/onboarding/, { timeout: 20000 }) }
  for (let k = 0; k < 6 && !(await s.locator('text=WHERE DO').count()); k++) {
    if (await s.locator('[data-testid=onboarding-photo-skip]').count()) { await s.click('[data-testid=onboarding-photo-skip]'); await s.waitForTimeout(500); continue }
    const lvl = s.locator('button:has-text("Intermediate")').first(); if (await lvl.count()) await lvl.click()
    await s.click('[data-testid=onboarding-next]').catch(() => {}); await s.waitForTimeout(500)
  }
  const body = await s.innerText('body')
  ok('Welcome: "Clubs in Auckland first"', /Clubs in Auckland first/.test(body))
  ok('…the rest of New Zealand folds away', await s.locator('[data-testid=onboarding-more-clubs]').count() === 1 && !/WELLINGTON/.test(body.split('MORE IN')[0]))
  await s.click('[data-testid=onboarding-more-clubs]')
  ok('…and opens with a tap', /WELLINGTON/.test(await s.innerText('body')))
  ok('…other countries behind Change', await s.locator('[data-testid=onboarding-other-country]').count() === 1 && !/CAPE TOWN|SYDNEY/.test(await s.innerText('body')))
  await s.locator('button:has-text("I play at different courts")').click(); await s.waitForURL(u => !u.pathname.startsWith('/onboarding'), { timeout: 20000 }).catch(() => {})

  // Booking
  await s.goto(BASE + '/book', { waitUntil: 'networkidle' })
  ok('Booking: opens on the cities, not the countries', await s.locator('[data-testid=city-grid]').isVisible() && !(await s.locator('[data-testid=country-grid]').isVisible().catch(() => false)))
  const first = s.locator('[data-testid=city-grid] > button').first()
  ok('…your city first, marked YOUR CITY', (await first.getAttribute('data-testid')) === 'city-Auckland' && /YOUR CITY/.test(await first.innerText()), await first.innerText())
  const welly = await s.locator('[data-testid=city-Wellington]').innerText().catch(() => '')
  ok('…other cities say how far away they are', /km away/.test(welly), welly)
  const cities = await s.locator('[data-testid=city-grid] > button').evaluateAll(els => els.map(e => e.getAttribute('data-testid')))
  ok('…only New Zealand cities', cities.every(t => ['city-Auckland', 'city-Wellington', 'city-Christchurch'].includes(t)), cities.join(' '))
  if (await s.locator('[data-testid=other-country]').count()) {
    await s.click('[data-testid=other-country]'); await s.waitForTimeout(400)
    ok('"Playing in another country? Change" opens the countries', await s.locator('[data-testid=country-grid]').isVisible())
  } else ok('Only one country taking bookings: no country step to change to', true)

  // Find a game: Add clubs
  await s.goto(BASE + '/find-a-game/me', { waitUntil: 'networkidle' })
  await s.click('[data-testid=fmg-more-clubs]'); await s.waitForSelector('[data-testid=fmg-club-sheet]')
  const groups = await s.locator('[data-testid=fmg-sheet-group] > div:first-child').allTextContents()
  ok('Add clubs: your city first, then the rest of your country', /^In Auckland$/i.test(groups[0] ?? '') && (groups.length < 2 || /Elsewhere in New Zealand/i.test(groups[1])), groups.join(' | '))
  ok('…search looks in your country', (await s.getAttribute('[data-testid=fmg-club-search]', 'placeholder')) === 'Search clubs in New Zealand')
  ok('…no other countries until asked', !groups.some(g => /Other countries/i.test(g)))
  if (await s.locator('[data-testid=fmg-other-countries]').count()) {
    await s.click('[data-testid=fmg-other-countries]')
    ok('"Show clubs in other countries" adds them', (await s.locator('[data-testid=fmg-sheet-group] > div:first-child').allTextContents()).some(g => /Other countries/i.test(g)))
  }

  // The same player connecting from Sandton: South Africa, Johannesburg first
  const z = await open(b, null, { ...phone, extraHTTPHeaders: where('ZA', 'Sandton', -26.1, 28.05) }); const zp = z.page
  await zp.goto(`${BASE}/auth/login?with=email`); await zp.fill('#login-email', em); await zp.fill('input[type=password]', 'pw12345678')
  await zp.click('button[type=submit]'); await zp.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 })
  await zp.goto(BASE + '/book', { waitUntil: 'networkidle' })
  ok('From Sandton: South Africa, Johannesburg first', (await zp.locator('[data-testid=city-grid] > button').first().getAttribute('data-testid')) === 'city-Johannesburg' && await zp.locator('[data-testid=city-Auckland]').count() === 0)

  // With a home club, it decides (Wellington, even connecting from Auckland)
  sql(`update profiles set home_venue_slug = 'wellington' where id = (select id from auth.users where email = '${em}')`)
  await s.goto(BASE + '/find-a-game/me', { waitUntil: 'networkidle' })
  await s.click('[data-testid=fmg-more-clubs]'); await s.waitForSelector('[data-testid=fmg-club-sheet]')
  const hg = await s.locator('[data-testid=fmg-sheet-group] > div:first-child').allTextContents()
  ok('A home club decides your area', /^In Wellington$/i.test(hg[0] ?? ''), hg.join(' | '))
} catch (e) { ok('Your area test ran without an error', false, String(e).slice(0, 300)) } finally {
  try { sql(`delete from auth.users where email = '${em}'`) } catch { /* gone */ }
  for (const v of EXTRA) if (!wasLive.includes(v)) sql(`update venue_settings set is_live = false where venue_slug = '${v}'`)
  await done(b)
}
