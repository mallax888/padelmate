// Shared bits for the browser tests: Playwright, sign-in as a test person, pass/fail counting and page checks.
import { createRequire } from 'node:module'
export const { chromium, devices } = createRequire(import.meta.url)('playwright')
export const BASE = process.env.BASE_URL ?? 'http://localhost:3000'
export const PEOPLE = {
  owner: { email: 'owner@test.nz', id: 'a0000000-0000-0000-0000-000000000001', phone: '021 555 0001' },
  desk: { email: 'desk@test.nz', id: 'a0000000-0000-0000-0000-000000000002', phone: '021 555 0002' },
  alice: { email: 'alice@test.nz', id: 'a0000000-0000-0000-0000-000000000003', phone: '021 555 0003' },
  ben: { email: 'ben@test.nz', id: 'a0000000-0000-0000-0000-000000000004', phone: '021 555 0004' },
  cara: { email: 'cara@test.nz', id: 'a0000000-0000-0000-0000-000000000005', phone: '021 555 0005' },
}
let pass = 0, fail = 0
export const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${!cond && extra ? ' — ' + extra : ''}`) }
export const done = async browser => { await browser?.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0) }

// A signed-in (or signed-out, who = null) page that records every response body and page error.
export async function open(browser, who, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts })
  const page = await ctx.newPage(); const bodies = [], errors = []
  page.on('response', async r => { try { const u = r.url(); if (u.includes(':54321') || u.startsWith(BASE)) bodies.push({ u, t: await r.text() }) } catch {} })
  page.on('pageerror', e => errors.push(String(e).slice(0, 200)))
  if (who) {
    await page.goto(`${BASE}/auth/login?with=email`); await page.fill('#login-email', PEOPLE[who].email); await page.fill('input[type=password]', 'pw12345678')
    await page.click('button[type=submit]'); await page.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 })
  }
  return { ctx, page, bodies, errors }
}
// Load a page: its status, whether it showed the "Something went wrong" screen, and whether it scrolls sideways.
export async function visit(page, path) {
  const r = await page.goto(BASE + path, { waitUntil: 'networkidle' })
  const html = await page.content()
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  return { status: r?.status() ?? 0, broken: /Something went wrong/.test(html), wide, html, url: page.url() }
}

// Book a court, "When?": pick the day `n` days after the first one on offer, turning to its month if it isn't showing.
export async function pickDay(page, n) {
  const tiles = page.locator('[data-testid=date-tile]'); await tiles.first().waitFor({ timeout: 15000 })
  const first = await page.locator('[data-testid=date-tile][aria-label*=", today"]').first().getAttribute('data-date').catch(() => null) ?? await tiles.first().getAttribute('data-date')
  return pickDate(page, new Date(Date.parse(`${first}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10))
}
export async function showDate(page, date) {
  const tile = page.locator(`[data-testid=date-tile][data-date="${date}"]`)
  for (let i = 0; i < 3 && !await tile.count(); i++) { const m = await page.locator('[data-testid=month-name]').getAttribute('data-month'); await page.locator(`[data-testid=month-${date.slice(0, 7) > m ? 'next' : 'back'}]`).click() }
  return tile
}
export const pickDate = async (page, date) => (await showDate(page, date)).click()
