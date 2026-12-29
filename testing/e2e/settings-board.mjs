// Club settings: every setting and what it's set to, as tiles on a computer and one short list on a phone; a tap opens
// just that setting (a drawer on the right on a computer, a sheet on a phone).
import { chromium, open, visit, ok, done } from './kit.mjs'
const CLUB = 'auckland-takapuna'
const b = await chromium.launch()
const o = await open(b, 'owner', { viewport: { width: 1440, height: 900 } }); const p = o.page
await visit(p, `/admin/setup?venue=${CLUB}`)
await p.waitForSelector('[data-testid=settings-board]', { timeout: 10000 }).catch(() => {})
const tiles = await p.locator('[data-testid^=setting-]:not([data-testid=setting-value]):not([data-testid=setting-flag])').count()
ok('Club settings shows the settings as tiles', tiles >= 9, String(tiles))
const values = await p.locator('[data-testid=setting-value]').allInnerTexts()
ok('…each tile says what it is set to now', values.length >= 9 && values.every(v => v.trim().length > 0), values.join(' | '))
const h = await p.evaluate(() => document.querySelector('[data-testid=settings-board]').getBoundingClientRect().bottom + window.scrollY)
ok('…and the whole page is about one screen tall, not 4,000px', h < 1500, String(Math.round(h)))
ok('No setting is open until you tap one', await p.locator('[data-testid=settings-drawer]').count() === 0)

await p.click('[data-testid=setting-cancellation]')
await p.waitForSelector('[data-testid=settings-drawer] [data-testid=cancellation-settings]', { timeout: 5000 }).catch(() => {})
ok('Tapping Cancellations opens just that setting in the drawer', await p.locator('[data-testid=settings-drawer] [data-testid=cancellation-settings]').count() === 1 && await p.locator('[data-testid=settings-drawer] [data-testid=briefing-settings]').count() === 0)
const box = await p.locator('[data-testid=settings-drawer] > div').boundingBox()
ok('…on the right on a computer', !!box && box.x > 900 && box.height > 800, JSON.stringify(box))
await p.keyboard.press('Escape')
ok('Esc closes it', await p.locator('[data-testid=settings-drawer]').count() === 0)

await p.click('[data-testid=setting-hours]')
ok('Opening hours opens in its own pop-up, with Save hours', await p.locator('[data-testid=hours-sheet] select').count() > 0 && await p.innerText('[data-testid=sheet-action]') === 'Save hours')
await p.keyboard.press('Escape')
await p.click('[data-testid=setting-regulars]'); await p.click('[data-testid=settings-drawer-close]')
ok('The ✕ closes it', await p.locator('[data-testid=settings-drawer]').count() === 0)

await visit(p, `/admin/setup?venue=${CLUB}#running-costs`)
await p.waitForSelector('[data-testid=settings-drawer]', { timeout: 5000 }).catch(() => {})
ok('A link to #running-costs (from Money) opens that setting', await p.locator('[data-testid=settings-drawer] [data-testid=running-costs-settings]').count() === 1)
ok('Courts and prices goes to the Courts page', (await p.locator('[data-testid=setting-courts]').getAttribute('href')) === `/admin/courts?venue=${CLUB}`)
ok('Starter pack is a tile that goes to its page', /\/admin\/starter/.test(await p.locator('[data-testid=setting-starter]').getAttribute('href') ?? ''))

// On a phone: one short list, a row for each setting; the setting opens as a sheet from the bottom.
const m = await open(b, 'owner', { viewport: { width: 390, height: 844 } })
await visit(m.page, `/admin/setup?venue=${CLUB}`)
const rows = await m.page.evaluate(() => [...document.querySelectorAll('.setting-tile')].map(e => Math.round(e.getBoundingClientRect().height)))
ok('On a phone each setting is one short row, none under 44px', rows.length >= 9 && rows.every(h => h >= 44 && h <= 64), rows.join(' '))
const cut = await m.page.evaluate(() => [...document.querySelectorAll('.setting-tile span')].filter(e => e.offsetWidth && e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden').map(e => e.textContent))
ok('…with no words cut off', cut.length === 0, cut.join(' | '))
await m.page.click('[data-testid=setting-regulars]').catch(() => {})
await m.page.waitForSelector('[data-testid=settings-drawer]', { timeout: 5000 }).catch(() => {})
const mb = await m.page.locator('[data-testid=settings-drawer] > div').boundingBox()
ok('On a phone the setting opens as a sheet from the bottom', !!mb && mb.x < 2 && mb.y + mb.height > 840 && await m.page.locator('[data-testid=settings-drawer] [data-testid=regulars-rules]').count() === 1, JSON.stringify(mb))
const wide = await m.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
ok('…and nothing is wider than the phone', wide)
ok('No page errors', o.errors.length === 0 && m.errors.length === 0, [...o.errors, ...m.errors].join(' | '))
await done(b)
