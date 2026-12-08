// A new player can skip the mobile number when joining; Home then asks for it in a small card, which goes once saved.
import { chromium, ok, done, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const NEW = 'a0000000-0000-0000-0000-0000000000ab'
const clean = () => sql(`delete from profiles where id = '${NEW}'; delete from auth.users where id = '${NEW}'`)
clean()
sql(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ('${NEW}', 'skip@test.nz', 'pw12345678', '{"full_name":"Sam Skip"}')`)
sql(`update public.profiles set email = 'skip@test.nz', full_name = 'Sam Skip', onboarding_completed = false, phone = null where id = '${NEW}'`)
const b = await chromium.launch()
try {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const errors = []
  p.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  await p.goto(BASE + '/auth/login'); await p.fill('#login-email', 'skip@test.nz'); await p.fill('input[type=password]', 'pw12345678'); await p.click('button[type=submit]')
  await p.waitForURL(u => /onboarding/.test(u.pathname), { timeout: 30000 })
  for (let i = 0; i < 6 && await p.locator('input[data-testid=onboarding-mobile]').count() === 0; i++) {
    const pick = p.locator('main button:not([data-testid=onboarding-next]):not(:text-is("Back"))').first()
    if (await p.locator('input[type=text], input:not([type])').count()) await p.locator('input[type=text], input:not([type])').first().fill('Sam').catch(() => {})
    else await pick.click().catch(() => {})
    await p.locator('[data-testid=onboarding-next]').click().catch(() => {}); await p.waitForTimeout(500)
  }
  ok('The mobile step has "Skip for now"', await p.locator('[data-testid=onboarding-skip-mobile]').isVisible())
  await p.click('[data-testid=onboarding-skip-mobile]')
  await p.waitForURL(u => !/onboarding/.test(u.pathname), { timeout: 20000 }).catch(() => {})
  ok('Skipping finishes joining', !/onboarding/.test(p.url()) && sql(`select onboarding_completed from profiles where id = '${NEW}'`) === 't', p.url())
  await p.goto(BASE + '/home', { waitUntil: 'networkidle' })
  ok('Home asks for the number', await p.locator('[data-testid=add-mobile-card]').isVisible())
  await p.fill('[data-testid=add-mobile-input]', '021 555 0123'); await p.click('[data-testid=add-mobile-save]')
  await p.locator('[data-testid=add-mobile-card]').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  ok('…saves it, and the card goes', await p.locator('[data-testid=add-mobile-card]').count() === 0 && sql(`select coalesce(phone, '') from profiles where id = '${NEW}'`) !== '', sql(`select coalesce(phone, '') from profiles where id = '${NEW}'`))
  await p.goto(BASE + '/home', { waitUntil: 'networkidle' })
  ok('…and stays gone', await p.locator('[data-testid=add-mobile-card]').count() === 0)
  ok('No page errors', errors.length === 0, errors.join(' | '))
} finally { clean() }
await done(b)
