// Change on Home's next game goes straight to picking a new court and time, on a phone and a computer. Too late to
// move it: it opens the booking and says why.
import { chromium, devices, open, visit, ok, done, PEOPLE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim().split('\n')[0]
const A = PEOPLE.alice.id, made = []
// Alice's next game, `mins` from now on the club's clock (nothing else of hers comes first).
const game = mins => {
  const id = sql(`set session_replication_role = replica; insert into public.bookings (user_id, court_id, date, start_time, end_time, duration_minutes, price_nzd, status, payment_method, notes)
    select '${A}', c.id, t::date, date_trunc('hour', t)::time, (date_trunc('hour', t) + interval '59 minutes')::time, 60, 40, 'confirmed', 'card', 'home-change'
    from public.courts c, (select (now() at time zone 'Pacific/Auckland') + interval '${mins} minutes' as t) x where c.venue_slug = 'auckland-takapuna' order by c.name limit 1 returning id`)
  const row = id === 'SET' ? sql(`select id from public.bookings where notes = 'home-change' order by created_at desc limit 1`) : id
  made.push(row); return row
}
const clear = () => sql(`set session_replication_role = replica; delete from public.bookings where notes = 'home-change'`)
const later = `select string_agg(id::text, ',') from public.bookings where user_id = '${A}' and status = 'confirmed' and date >= (now() at time zone 'Pacific/Auckland')::date`
const others = sql(later)
const list = others ? others.split(',').map(x => `'${x}'`).join(',') : null
const b = await chromium.launch()
try {
  if (list) sql(`set session_replication_role = replica; update public.bookings set status = 'cancelled' where id in (${list})`)
  clear()
  const id = game(60 * 24 * 4)
  for (const [name, opts] of [['phone', { ...devices['iPhone SE'], defaultBrowserType: undefined }], ['computer', { viewport: { width: 1280, height: 860 } }]]) {
    const { ctx, page } = await open(b, 'alice', opts)
    await visit(page, '/home')
    await page.locator('a[aria-label="Change booking"]:visible').first().click()
    const pop = page.locator('[data-testid=change-booking]')
    ok(`${name}: Change opens "Tap a court to move it" straight away`, await pop.getByText('Tap a court to move it').waitFor({ timeout: 8000 }).then(() => true, () => false))
    ok(`${name}: …with free courts to tap`, await pop.locator('[data-testid=change-row]').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
    ok(`${name}: …and a refresh won't ask again`, !page.url().includes('change=') && page.url().includes(id), page.url())
    await page.keyboard.press('Escape'); await page.waitForTimeout(600)
    ok(`${name}: closing it leaves nothing in the way`, await pop.count() === 0)
    await page.reload(); await page.waitForTimeout(1200)
    ok(`${name}: after a refresh the booking is open, not the pop-up`, await pop.count() === 0 && await page.locator('[data-testid=booking-open]').count() === 1)
    const top = await page.locator(`#booking-${id}`).evaluate(e => e.getBoundingClientRect().top)
    ok(`${name}: …and you see its top, with the date and time`, top >= 0 && top < 400, String(top))
    await ctx.close()
  }
  clear(); game(130)
  const { ctx, page } = await open(b, 'alice', { viewport: { width: 375, height: 667 } })
  await visit(page, '/home')
  await page.locator('a[aria-label="Change booking"]:visible').first().click()
  ok('Too late to move: it says so', await page.getByText(/too late to move this game\. Changes close \d+ hours? before/).first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  ok('…with the booking open and no pop-up', await page.locator('[data-testid=booking-open]').count() === 1 && await page.locator('[data-testid=change-booking]').count() === 0)
  await ctx.close()
} finally {
  clear()
  if (list) sql(`set session_replication_role = replica; update public.bookings set status = 'confirmed' where id in (${list})`)
}
await done(b)
