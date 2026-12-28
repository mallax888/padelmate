// A new player from a club's page: tapping a free time, signing up and setting up lands them back on that day and
// time (not the start of booking), and the length prices are for that time (peak included), matching what they pay.
// And one invite link works for a whole group: each friend who opens it gets the next open spot on the game.
import { chromium, devices, open, ok, done, BASE, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const V = 'auckland-takapuna', EMAIL = 'linker@test.nz'
const clean = () => {
  sql(`delete from public.profiles where email = '${EMAIL}'; delete from auth.users where email = '${EMAIL}'`)
  sql(`delete from public.bookings where notes = 'group-link test'`)
}
clean()
// Court 9 (no peak price) would undercut every court at peak; off for this test so the peak rate shows.
const c9 = sql(`select coalesce(string_agg(id::text, ','), '') from public.courts where venue_slug = '${V}' and name = 'Court 9' and is_active`)
if (c9) sql(`update public.courts set is_active = false where id in ('${c9.split(',').join("','")}')`)
const day = sql(`select to_char((now() at time zone 'Pacific/Auckland')::date + 2, 'YYYY-MM-DD')`)
const b = await chromium.launch()
try {
  // 1. Club link → tap a peak time → sign up → set up → back on that day and time.
  const ctx = await b.newContext({ ...devices['Pixel 7'] }); const p = await ctx.newPage(); const errors = []
  p.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  await p.goto(`${BASE}/auth/signup?with=email&next=${encodeURIComponent(`/book?club=${V}&date=${day}&at=18:30`)}`, { waitUntil: 'networkidle' })
  await p.fill('#signup-name', 'Lin Ker'); await p.fill('#signup-email', EMAIL); await p.fill('#signup-mobile', '021 555 0177'); await p.fill('#signup-password', 'pw12345678')
  await p.locator('button[type=submit]').click()
  await p.waitForURL(u => /onboarding/.test(u.pathname), { timeout: 20000 })
  ok('Sign-up: set-up keeps where they were going', /next=/.test(p.url()) && decodeURIComponent(p.url()).includes(`date=${day}`), p.url())
  for (let i = 0; i < 8 && /onboarding/.test(p.url()); i++) {
    // The photo step's main button now picks a photo; these runs skip it.
    if (await p.locator('[data-testid=onboarding-photo-skip]').count()) { await p.click('[data-testid=onboarding-photo-skip]'); await p.waitForTimeout(600); continue }
    if (await p.locator('input[data-testid=onboarding-mobile]').isVisible().catch(() => false)) await p.fill('input[data-testid=onboarding-mobile]', '021 555 0909')
    else { const input = p.locator('input[type=text]:visible').first(); if (await input.count()) await input.fill('Lin').catch(() => {}); else await p.locator('main button:visible:not([data-testid=onboarding-next])').filter({ hasNotText: /^Back$/ }).nth(1).click().catch(() => {}) }
    await p.locator('[data-testid=onboarding-next]').click().catch(() => {}); await p.waitForTimeout(1200)
  }
  await p.waitForLoadState('networkidle')
  ok('…and lands back on that day and time, asking how long', p.url().includes(`date=${day}`) && p.url().includes('at=18') && await p.locator('[data-testid=length-dial]').first().isVisible(), p.url())
  const sixty = await p.locator('[data-testid=length-dial][data-minutes="60"]').innerText()
  ok('Length prices: at that time\'s rate (6:30 pm is peak: $80.00 an hour, not $70.00)', /\$80\.00/.test(sixty), sixty.replace(/\s+/g, ' '))
  ok('No page errors', errors.length === 0, errors.join(' | '))
  await ctx.close()

  // 2. One link, a whole group: Alice books with three open spots; Ben and Cara both open the same link.
  const court = sql(`select id from public.courts where venue_slug = '${V}' and name = 'Court 2'`)
  const bk = sql(`insert into public.bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method, notes)
    values ('${PEOPLE.alice.id}', '${court}', '${day}', '07:00', '08:30', 90, 120, 'confirmed', 'card', 'group-link test') returning id`).split('\n')[0]
  const tokens = ['grpA', 'grpB', 'grpC'].map(t => `${t}${Date.now()}xxxxxxxxxxxx`.slice(0, 24))
  for (const t of tokens) sql(`insert into public.booking_splits (booking_id, invited_by, amount_nzd, status, invite_token) values ('${bk}', '${PEOPLE.alice.id}', 30, 'pending', '${t}')`)
  const seatOf = who => sql(`select coalesce(invite_token, '') from public.booking_splits where booking_id = '${bk}' and user_id = '${PEOPLE[who].id}'`)
  for (const who of ['ben', 'cara']) {
    const f = await open(b, who, { ...devices['Pixel 7'] })
    await f.page.goto(`${BASE}/join/${tokens[0]}`, { waitUntil: 'networkidle' })
    // First come, first serve: paying takes the spot.
    await f.page.click('[data-testid=invite-join]'); await f.page.waitForURL(/12111\/pay/, { timeout: 20000 })
    await f.page.getByTestId('pay').click(); await f.page.waitForURL(/mybookings/, { timeout: 20000 }); await f.page.waitForTimeout(1200)
    await f.ctx.close()
  }
  ok('Group link: Ben gets the first spot, Cara (same link) the next one', seatOf('ben') === tokens[0] && seatOf('cara') === tokens[1], `${seatOf('ben')} / ${seatOf('cara')}`)
  const again = await open(b, 'cara', { ...devices['Pixel 7'] })
  await again.page.goto(`${BASE}/join/${tokens[0]}`, { waitUntil: 'networkidle' })
  ok('…and Cara opening it again is shown her own spot', again.page.url().includes(tokens[1]), again.page.url())
  await again.ctx.close()
  sql(`update public.booking_splits set user_id = '${PEOPLE.desk.id}' where invite_token = '${tokens[2]}'`)
  const late = await open(b, 'owner', { ...devices['Pixel 7'] })
  await late.page.goto(`${BASE}/join/${tokens[0]}`, { waitUntil: 'networkidle' })
  ok('…once every spot has gone, the link says so', /already taken|taken|full/i.test(await late.page.locator('body').innerText()))
  await late.ctx.close()
} finally {
  clean()
  if (c9) sql(`update public.courts set is_active = true where id in ('${c9.split(',').join("','")}')`)
}
await done(b)
