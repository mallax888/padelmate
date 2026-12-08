// Every new player gives a mobile number when joining: there is no skipping it, and "Continue" waits for a real one.
// An older account without one sees a slim line on Home ("Add" opens the box in place), gone once it's saved.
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
const login = async (p, email) => { await p.goto(BASE + '/auth/login'); await p.fill('#login-email', email); await p.fill('input[type=password]', 'pw12345678'); await p.click('button[type=submit]') }
const b = await chromium.launch()
try {
  // 1. Joining: the mobile step can't be skipped.
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage(); const errors = []
  p.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  await login(p, 'join@test.nz')
  await p.waitForURL(u => /onboarding/.test(u.pathname), { timeout: 30000 })
  for (let i = 0; i < 6 && await p.locator('input[data-testid=onboarding-mobile]').count() === 0; i++) {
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

  // 2. An older account without a number: one slim line on Home.
  for (const [w, h, label] of [[1280, 900, 'computer'], [390, 844, 'phone']]) {
    const c = await b.newContext({ viewport: { width: w, height: h } }); const q = await c.newPage()
    q.on('pageerror', e => errors.push(String(e).slice(0, 200)))
    await login(q, 'older@test.nz'); await q.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 })
    await q.goto(BASE + '/home', { waitUntil: 'networkidle' })
    const box = await q.locator('[data-testid=add-mobile-card]').boundingBox()
    const gift = await q.locator('[data-testid=give-padel]').boundingBox().catch(() => null)
    if (gift) {
      // December: a small tile at the bottom, beside the gift card on a computer (gift 2/3, mobile 1/3), under it on a phone.
      const beside = label === 'computer'
        ? Math.abs(box.y - gift.y) < 4 && Math.abs(box.width / (box.width + gift.width) - 1 / 3) < 0.06
        : box.y > gift.y + gift.height - 2 && Math.abs(box.width - gift.width) < 4
      ok(`Older account (${label}): Home asks in a small tile ${label === 'computer' ? 'beside' : 'under'} the gift card`, !!box && beside && await q.locator('[data-testid=add-mobile-input]').count() === 0, JSON.stringify({ box, gift }))
    } else {
      ok(`Older account (${label}): Home asks in one slim line`, !!box && box.height <= (label === 'phone' ? 80 : 60) && await q.locator('[data-testid=add-mobile-input]').count() === 0, JSON.stringify(box))
    }
    const next = await q.locator('[data-testid=next-game], [data-testid=next-game-desktop]').first().boundingBox().catch(() => null)
    ok(`…not above the next game (${label})`, !next || box.y > next.y, JSON.stringify({ box: box?.y, next: next?.y }))
    if (label === 'phone') {
      await q.click('[data-testid=add-mobile-open]')
      ok('…"Add" opens the number box in place', await q.locator('[data-testid=add-mobile-input]').isVisible())
      await q.fill('[data-testid=add-mobile-input]', '021 555 0124'); await q.click('[data-testid=add-mobile-save]')
      await q.locator('[data-testid=add-mobile-card]').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
      ok('…saves it, and the line goes', await q.locator('[data-testid=add-mobile-card]').count() === 0 && sql(`select coalesce(phone, '') from profiles where id = '${OLD}'`) !== '')
      await q.goto(BASE + '/home', { waitUntil: 'networkidle' })
      ok('…and stays gone', await q.locator('[data-testid=add-mobile-card]').count() === 0)
    }
    await c.close()
  }
  ok('No page errors', errors.length === 0, errors.join(' | '))
} finally { clean() }
await done(b)
