// Google sign-in and mobile numbers.
// - Google: the button is on log in and sign-up, and sends the player to Google with the way back (and where they were going).
// - Mobiles: a new player gives one in the welcome steps (specials only if ticked), saved through the server.
// - Walk-in bookings were taken out (players book on their own phone): no button, no route.
import { chromium, open, visit, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const waitFor = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 400)) } return fn() }
const CLUB = 'auckland-takapuna'
const NEW = { id: 'a0000000-0000-0000-0000-0000000000b1', email: 'newbie@test.nz' }, OLD = { id: 'a0000000-0000-0000-0000-0000000000b2', email: 'oldie@test.nz' }
const clean = () => sql(`delete from auth.users where id in ('${NEW.id}', '${OLD.id}')`)
clean()
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values
  ('${NEW.id}', '${NEW.email}', 'pw12345678', '{"full_name":"Nova Newbie"}'), ('${OLD.id}', '${OLD.email}', 'pw12345678', '{"full_name":"Olly Oldie"}');
  update profiles set email = '${OLD.email}', onboarding_completed = true, home_venue_slug = '${CLUB}', phone = null where id = '${OLD.id}';
  update profiles set email = '${NEW.email}' where id = '${NEW.id}'`)
const login = async (b, email) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage()
  await page.goto(`${BASE}/auth/login?with=email`); await page.fill('#login-email', email); await page.fill('input[type=password]', 'pw12345678')
  await page.click('button[type=submit]'); await page.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 })
  return page
}
const phone = id => sql(`select coalesce(phone, '') || '|' || sms_offers from profiles where id = '${id}'`)

const b = await chromium.launch()
try {
  // ── Google ──
  const anon = await open(b, null, { viewport: { width: 390, height: 844 } }); const ap = anon.page
  await visit(ap, '/auth/login?next=%2Fbook')
  ok('Log in: Continue with Google', await ap.locator('[data-testid=google-button]').count() === 1 && /terms/.test(await ap.locator('[data-testid=google-signin]').textContent() ?? ''))
  const [req] = await Promise.all([ap.waitForRequest(r => r.url().includes('/auth/v1/authorize'), { timeout: 10000 }).catch(() => null), ap.click('[data-testid=google-button]')])
  const u = req ? new URL(req.url()) : null
  ok('Google: off to Google, with the way back and where they were going', u?.searchParams.get('provider') === 'google' && /\/auth\/callback\?next=%2Fbook$/.test(u?.searchParams.get('redirect_to') ?? ''), req?.url())
  await visit(ap, '/auth/signup')
  ok('Sign-up: Continue with Google too, above the email form', await ap.locator('[data-testid=google-button]').count() === 1)

  // ── Mobiles ──
  const np = await login(b, NEW.email)
  await visit(np, '/onboarding')
  if (await np.locator('input[placeholder=Nickname]').count()) { await np.fill('input[placeholder=Nickname]', 'Nova'); await np.click('[data-testid=onboarding-next]') }
  // The optional photo step (Google sign-ins without a Google photo see it): Skip for now.
  ok('Sign-up offers an optional photo, with Skip for now', await np.locator('[data-testid=onboarding-photo]').count() === 1 && await np.locator('[data-testid=onboarding-photo-skip]').count() === 1)
  await np.click('[data-testid=onboarding-photo-skip]')
  await np.getByText('Intermediate').first().click(); await np.click('[data-testid=onboarding-next]')
  await np.getByText('Pacific Padel Takapuna').first().click(); await np.click('[data-testid=onboarding-next]')
  ok('Welcome steps: the last one asks for a mobile', await np.locator('[data-testid=onboarding-mobile]').count() === 1)
  await np.fill('[data-testid=onboarding-mobile]', '09 123 4567')
  ok('A landline is not accepted', await np.locator('[data-testid=onboarding-next]').isDisabled() && /doesn.t look like a mobile/.test(await np.locator('body').innerText()))
  ok('Specials: unticked to start with', !(await np.isChecked('[data-testid=onboarding-offers]')))
  await np.fill('[data-testid=onboarding-mobile]', '021 555 7788'); await np.click('[data-testid=onboarding-next]')
  await np.waitForURL(u => !u.pathname.startsWith('/onboarding'), { timeout: 20000 }).catch(() => {})
  ok('Saved as +64, and no yes to specials', phone(NEW.id) === '+64215557788|false', phone(NEW.id))
  ok('Welcome finished', sql(`select onboarding_completed from profiles where id = '${NEW.id}'`) === 't')

  // Players who joined before the welcome steps asked for a mobile are not asked again on Home (the card was taken out).
  const op = await login(b, OLD.email)
  await visit(op, '/home')
  ok('Home: no Add your mobile card', await op.locator('[data-testid=add-mobile]').count() === 0)
  const s0 = await op.evaluate(async () => (await fetch('/api/profile/mobile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile: '022 444 5566', offers: true }) })).status)
  ok('Saving a mobile through the server still works, with a yes to specials (and when)', s0 === 200 && phone(OLD.id) === '+64224445566|true' && sql(`select sms_offers_at is not null from profiles where id = '${OLD.id}'`) === 't', phone(OLD.id))

  // ── Walk-ins were taken out: no button, no route ──
  const d = await open(b, 'desk', { viewport: { width: 390, height: 844 } })
  await visit(d.page, `/admin/today?venue=${CLUB}`)
  ok('Front desk: no walk-in booking button', await d.page.getByText('Walk-in booking').count() === 0)
  const gone = await d.page.evaluate(async c => (await fetch(`/api/admin/walk-in?venueSlug=${c}`)).status, CLUB)
  ok('…and no walk-in route', gone === 404, String(gone))
  ok('Front desk tips: walk-ins book on their own phone', /Walk-ins book on their phone/.test(await d.page.locator('[data-testid=getting-started]').textContent().catch(() => '') ?? '') || await d.page.locator('[data-testid=getting-started]').count() === 0)
  const pa = await open(b, 'alice')
  const s4 = await pa.page.evaluate(async () => (await fetch('/api/profile/mobile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mobile: 'nope' }) })).status)
  ok('Saving a mobile that isn\'t one is refused', s4 === 400)
} finally {
  clean()
}
await done(b)
