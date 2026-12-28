// Every new player gives a mobile number when joining: there is no skipping it, and "Continue" waits for a real one.
// The sign-up form asks for it; older accounts without one aren't stopped or nagged.
import { chromium, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const NEW = 'a0000000-0000-0000-0000-0000000000ab', OLD = 'a0000000-0000-0000-0000-0000000000ac'
const clean = () => sql(`delete from profiles where id in ('${NEW}', '${OLD}'); delete from auth.users where id in ('${NEW}', '${OLD}')`)
clean()
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('${NEW}', 'join@test.nz', 'pw12345678', '{"full_name":"Sam Join"}'), ('${OLD}', 'older@test.nz', 'pw12345678', '{"full_name":"Olive Older"}')`)
sql(`update public.profiles set email = 'join@test.nz', full_name = 'Sam Join', onboarding_completed = false, phone = null where id = '${NEW}'`)
// An account from before every player was asked for a number: joined, no mobile.
sql(`update public.profiles set email = 'older@test.nz', full_name = 'Olive Older', onboarding_completed = true, phone = null, home_venue_slug = 'auckland-takapuna' where id = '${OLD}'`)
const login = async (p, email) => { await p.goto(BASE + '/auth/login?with=email'); await p.fill('#login-email', email); await p.fill('input[type=password]', 'pw12345678'); await p.click('button[type=submit]') }
const b = await chromium.launch()
try {
  // 1. Joining: the mobile step can't be skipped.
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const errors = []
  p.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  await login(p, 'join@test.nz')
  await p.waitForURL(u => /onboarding/.test(u.pathname), { timeout: 30000 })
  for (let i = 0; i < 6 && await p.locator('input[data-testid=onboarding-mobile]').count() === 0; i++) {
    // The photo step's main button now picks a photo; these runs skip it.
    if (await p.locator('[data-testid=onboarding-photo-skip]').count()) { await p.click('[data-testid=onboarding-photo-skip]'); await p.waitForTimeout(600); continue }
    const pick = p.locator('main button:not([data-testid=onboarding-next]):not(:text-is("Back"))').first()
    if (await p.locator('input[type=text], input:not([type])').count()) await p.locator('input[type=text], input:not([type])').first().fill('Sam').catch(() => {})
    else await pick.click().catch(() => {})
    await p.locator('[data-testid=onboarding-next]').click().catch(() => {}); await p.waitForTimeout(500)
  }
  ok('Joining: the mobile step has no "Skip"', await p.locator('input[data-testid=onboarding-mobile]').isVisible() && await p.locator('[data-testid=onboarding-skip-mobile]').count() === 0 && !/skip/i.test(await p.locator('body').innerText()))
  ok('…and "Continue" waits for a number', await p.locator('[data-testid=onboarding-next]').isDisabled())
  await p.fill('input[data-testid=onboarding-mobile]', '021 555 0123')
  await p.locator('[data-testid=onboarding-next]').click()
  await p.waitForURL(u => !/onboarding/.test(u.pathname), { timeout: 20000 }).catch(() => {})
  ok('…with one, joining finishes and the number is saved', sql(`select onboarding_completed || '|' || coalesce(phone, '') from profiles where id = '${NEW}'`).startsWith('true|+64'), sql(`select onboarding_completed || '|' || coalesce(phone, '') from profiles where id = '${NEW}'`))
  await p.goto(BASE + '/home', { waitUntil: 'networkidle' })
  ok('…and Home doesn\'t ask again', await p.locator('[data-testid=add-mobile-card]').count() === 0)
  await ctx.close()

  // 2. The sign-up form itself asks for the mobile (no separate page later), and then the welcome steps don't ask again.
  {
    const EMAIL = 'formjoin@test.nz'
    sql(`delete from profiles where id in (select id from auth.users where email = '${EMAIL}'); delete from auth.users where email = '${EMAIL}'`)
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const q = await c.newPage()
    q.on('pageerror', e => errors.push(String(e).slice(0, 200)))
    await q.goto(BASE + '/auth/signup?with=email', { waitUntil: 'networkidle' })
    ok('Sign-up form: a Mobile box, required', await q.locator('#signup-mobile').isVisible() && await q.locator('#signup-mobile').getAttribute('required') !== null)
    await q.fill('#signup-name', 'Fay Form'); await q.fill('#signup-email', EMAIL); await q.fill('#signup-mobile', '09 123 4567'); await q.fill('#signup-password', 'pw12345678')
    await q.click('button[type=submit]'); await q.waitForTimeout(1200)
    ok('…a landline is turned away before the account is made', new URL(q.url()).pathname === '/auth/signup' && sql(`select count(*) from auth.users where email = '${EMAIL}'`) === '0')
    await q.fill('#signup-mobile', '021 555 0166'); await q.click('button[type=submit]')
    await q.waitForURL(u => /onboarding/.test(u.pathname), { timeout: 20000 }).catch(() => {})
    for (let i = 0; i < 6 && /onboarding/.test(new URL(q.url()).pathname); i++) {
      // The photo step's main button now picks a photo; these runs skip it.
      if (await q.locator('[data-testid=onboarding-photo-skip]').count()) { await q.click('[data-testid=onboarding-photo-skip]'); await q.waitForTimeout(600); continue }
      ok(`…welcome step ${i + 1} is not a mobile step`, await q.locator('input[data-testid=onboarding-mobile]').count() === 0)
      if (await q.locator('input[type=text], input:not([type])').count()) await q.locator('input[type=text], input:not([type])').first().fill('Fay').catch(() => {})
      else await q.locator('main button:not([data-testid=onboarding-next]):not(:text-is("Back"))').first().click().catch(() => {})
      await q.locator('[data-testid=onboarding-next]').click().catch(() => {}); await q.waitForTimeout(700)
    }
    const saved = sql(`select p.onboarding_completed || '|' || coalesce(p.phone, '') from profiles p join auth.users u on u.id = p.id where u.email = '${EMAIL}'`)
    ok('…joined, with the number from the form saved', saved === 'true|+64215550166', saved)
    sql(`delete from profiles where id in (select id from auth.users where email = '${EMAIL}'); delete from auth.users where email = '${EMAIL}'`)
    await c.close()
  }
  // 3. Older accounts without a number are not stopped or nagged: no extra page, no card on Home.
  {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const q = await c.newPage()
    await login(q, 'older@test.nz'); await q.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 })
    await q.goto(BASE + '/home', { waitUntil: 'networkidle' })
    ok('Older account: straight into Home, nothing in the way', new URL(q.url()).pathname === '/home' && await q.locator('[data-testid=add-mobile-card], [data-testid=add-mobile-page]').count() === 0, q.url())
    await c.close()
  }
  ok('No page errors', errors.length === 0, errors.join(' | '))
} finally { clean() }
await done(b)
