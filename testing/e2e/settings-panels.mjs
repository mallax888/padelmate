// Club settings, every panel that opens: the same look in all of them (no capital headings, nothing cut off, buttons big
// enough for a thumb), and every change in them is really saved.
import { execFileSync } from 'node:child_process'
import { chromium, open, visit, ok, done } from './kit.mjs'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-q', '-c', q]).toString().trim(), C = 'auckland-takapuna'
const KEYS = ['coaches', 'hire', 'cancellation', 'regulars', 'gifts', 'payouts', 'plans', 'packs', 'budget', 'running-costs', 'booking-link', 'briefing', 'club-tv']
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await new Promise(r => setTimeout(r, 150)) } return false }
const keep = ['cancellation_rules', 'regular_settings', 'club_running_costs', 'briefing_settings', 'club_plans', 'venue_settings'].filter(t => sql(`select to_regclass('public.${t}') is not null`) === 't')
const was = Object.fromEntries(keep.map(t => [t, sql(`select coalesce(json_agg(x), '[]') from ${t} x where venue_slug = '${C}'`)]))
const b = await chromium.launch()
try {
  const [ph, pc] = await Promise.all([open(b, 'owner', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }), open(b, 'owner')]), D = '[data-testid=settings-drawer]'
  const look = async p => { const bad = []; for (const k of KEYS) { await visit(p, `/admin/setup?venue=${C}&open=${k}`); if (!await p.locator(D).waitFor({ timeout: 6000 }).then(() => true, () => false)) { bad.push(`${k}: didn't open`); continue }
    await p.waitForTimeout(k === 'payouts' || k === 'club-tv' ? 700 : 150)
    bad.push(...await p.evaluate(key => { const box = document.querySelector('[data-testid=settings-drawer] > div'), out = [], seen = e => e.offsetWidth > 0 && e.offsetHeight > 0
      if (box.scrollWidth > box.clientWidth + 1) out.push(`${key}: wider than the panel`)
      for (const e of box.querySelectorAll('*')) { const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 3); if (own && seen(e) && getComputedStyle(e).textTransform === 'uppercase' && !e.closest('button')) out.push(`${key}: capitals “${e.textContent.trim().slice(0, 30)}”`) }
      if (['coaches', 'cancellation', 'regulars', 'gifts', 'payouts', 'plans', 'running-costs', 'booking-link', 'briefing', 'club-tv'].includes(key)) for (const e of box.querySelectorAll('button, a, select')) { const r = e.getBoundingClientRect(); if (seen(e) && r.height < 43.5 && !/Close/.test(e.getAttribute('aria-label') ?? '')) out.push(`${key}: “${(e.textContent || e.ariaLabel).trim().slice(0, 24)}” is ${Math.round(r.height)}px`) }
      return out }, k)) } return bad }
  const [small, wide] = await Promise.all([look(ph.page), look(pc.page)])
  ok('Small phone: every panel fits, no capital headings, buttons big enough to tap', small.length === 0, small.join(' | ')); ok('Computer: the same', wide.length === 0, wide.join(' | '))

  const p = pc.page, go = k => visit(p, `/admin/setup?venue=${C}&open=${k}`), rule = () => sql(`select free_hours || ' ' || after_action || ' ' || rain_refund from cancellation_rules where venue_slug = '${C}'`)
  await go('cancellation'); await p.click('[data-testid=cancel-hours-12]'); await until(() => rule().startsWith('12')); await p.waitForTimeout(300)
  await p.click('[data-testid=after-keep]'); await until(() => /keep/.test(rule())); await p.waitForTimeout(300); const rain = rule().split(' ')[2]; await p.click('[data-testid=rain-full]')
  ok('Cancellations: hours, what comes back and rain all save', await until(() => /^12 keep/.test(rule()) && rule().split(' ')[2] !== rain), rule())
  ok('…and the blue card says what players see', await until(async () => /Free until 12 hours before\s+After that, nothing comes back/.test(await p.innerText('[data-testid=cancel-now]'))), await p.innerText('[data-testid=cancel-now]'))
  await visit(p, `/admin/setup?venue=${C}`); ok('…and so does the tile', /12 hours\s+Then no refund/.test(await p.innerText('[data-testid=setting-cancellation]')))

  const cap = () => sql(`select coalesce(peak_court_cap::text, 'none') || ' ' || enabled from regular_settings where venue_slug = '${C}'`)
  await go('regulars'); await p.click('[data-testid=regular-cap-2]'); ok('Weekly regulars: a limit at peak saves with one tap', await until(() => cap().startsWith('2 ')), cap())
  await until(async () => await p.getAttribute('[data-testid=regular-cap-2]', 'aria-checked') === 'true'); await p.click('[data-testid=regular-cap-none]'); ok('…and back to no limit', await until(() => cap().startsWith('none')), cap())

  await go('briefing'); await p.selectOption('#briefing-hour', '9'); await p.waitForTimeout(600); await p.getByRole('switch', { name: 'By phone alert' }).click(); await p.waitForTimeout(800); await go('briefing')
  ok('Morning briefing: the time and how it’s sent save', await p.inputValue('#briefing-hour') === '9' && await p.getByRole('switch', { name: 'By phone alert' }).getAttribute('aria-checked') === 'false' && await p.getByRole('switch', { name: 'By email' }).getAttribute('aria-checked') === 'true')
  await go('running-costs'); await p.fill('[data-testid=running-costs-input]', '18000'); await p.click('[data-testid=running-costs-save]'); await p.waitForTimeout(900); await go('running-costs')
  ok('Running costs save, and say what that is a day', await p.inputValue('[data-testid=running-costs-input]') === '18000' && /works out at about \$/.test(await p.innerText('[data-testid=running-costs-daily]')))

  // Memberships: add a plan, change it, take it off sale, remove it.
  await go('plans'); await p.click('[data-testid=plan-add]'); await p.fill('#plan-name', 'Weekend'); await p.fill('#plan-price', '29'); await p.click('[data-testid=plan-discount-20]'); await p.click('[data-testid=sheet-action]')
  ok('Memberships: a new plan saves and the pop-up closes', await until(async () => await p.locator('[data-testid=plan-editor]').count() === 0) && await until(async () => /Weekend/.test(await p.innerText('[data-testid=membership-plans]'))))
  const row = p.locator('[data-testid=membership-plans] button', { hasText: 'Weekend' }); ok('…with its price, discount and that it’s on sale', /On sale, 20% off, no members yet\s+\$29\.00/.test(await row.innerText()), await row.innerText())
  await row.click(); await p.fill('#plan-price', '35'); await p.getByRole('switch', { name: 'Offer this plan' }).click(); await p.click('[data-testid=sheet-action]')
  ok('…changing the price and taking it off sale', await until(async () => /Off, 20% off, no members yet\s+\$35\.00/.test(await row.innerText().catch(() => ''))), await row.innerText().catch(() => ''))
  await row.click(); await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok('Esc closes the pop-up, not the panel under it', await p.locator('[data-testid=plan-editor]').count() === 0 && await p.locator(D).count() === 1)
  await row.click(); await p.click('[data-testid=plan-remove]'); await p.getByRole('button', { name: 'Remove the plan' }).click(); ok('…and removing it, after asking', await until(async () => await row.count() === 0))
  await p.click('[data-testid=plan-casual]'); ok('Casual has a name and extras, but no price to change', await p.locator('#plan-name').count() === 1 && await p.locator('#plan-price').count() === 0 && await p.locator('[data-testid=plan-discount]').count() === 0); await p.keyboard.press('Escape')
  await p.click('[data-testid=plan-club]'); ok('Club opens with its own price', await p.inputValue('#plan-price') === '49'); await p.keyboard.press('Escape')

  await go('booking-link'); ok('Booking link: the address, two posters, the desk guide and the code', /\/c\/auckland-takapuna$/.test(await p.innerText('[data-testid=booking-link-url]')) && await p.locator('[data-testid=poster-dark], [data-testid=poster-lime], [data-testid=desk-sheet-link-card], [data-testid=booking-qr-download]').count() === 4 && await p.locator('[data-testid=booking-qr] svg').count() === 1)
  const [file] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), p.click('[data-testid=booking-qr-download]')]); ok('…which saves as a picture', /booking-qr\.png$/.test(file.suggestedFilename()))
  // A club still being set up: the questions, then the same short list, each opening its own panel.
  sql(`insert into venue_settings (venue_slug, is_open_for_booking) values ('${C}', false) on conflict (venue_slug) do update set is_open_for_booking = false`)
  const se = await open(b, 'owner', { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }), q = se.page; await visit(q, `/admin/setup?venue=${C}`)
  const tall = await q.evaluate(() => document.documentElement.scrollHeight); ok('Being set up: the page isn’t every panel in one long scroll', tall < 2700 && await q.locator('[data-testid=settings-board]').count() === 1 && await q.locator('[data-testid=cancellation-settings]').count() === 0, String(tall))
  const cut = await q.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); return [...document.querySelectorAll('select')].filter(e => { const z = getComputedStyle(e); c.font = `${z.fontWeight} ${z.fontSize} ${z.fontFamily}`; return e.offsetWidth && c.measureText('10:30 pm').width > e.clientWidth - parseFloat(z.paddingLeft) - parseFloat(z.paddingRight) }).length }); ok('…and the opening times show in full on a small iPhone', cut === 0 && await q.locator('select').count() > 0, String(cut))
  await q.click('[data-testid=setting-cancellation]'); ok('…a setting opens with a tap', await q.locator(`${D} [data-testid=cancellation-settings]`).waitFor({ timeout: 5000 }).then(() => true, () => false)); pc.errors.push(...se.errors)
  ok('No page errors', !ph.errors.length && !pc.errors.length, [...ph.errors, ...pc.errors].join(' | '))
} catch (e) { ok('Ran without an error', false, String(e).slice(0, 500)) } finally {
  for (const t of keep) { sql(`delete from ${t} where venue_slug = '${C}'`); sql(`insert into ${t} select * from json_populate_recordset(null::${t}, '${was[t].replace(/'/g, "''")}')`) }
  await done(b)
}
