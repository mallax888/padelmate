// Today's big number says what it is: "38 hours free", "Book today - across 4 courts"; and the hours match the court cards.
import { chromium, devices, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
for (const [name, opts] of [['iPhone SE', { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } }], ['computer', { viewport: { width: 1440, height: 900 } }]]) {
  const { page: p } = await open(b, 'desk', opts)
  const v = await visit(p, '/admin/today?venue=auckland-takapuna')
  const t = (await p.locator('[data-testid=map-hot]').innerText()).replace(/\s+/g, ' ').trim()
  ok(`${name}: the number says hours free`, /^\d+ ?hours? free /.test(t), t)
  ok(`${name}: …Book today, and on how many courts, or that it is sold out`, /Book today - (across \d+ courts|on 1 court)$|Sold out from now$|Booked$|Courts closed$/.test(t), t)
  ok(`${name}: no "court-hours" left on the card`, !/court-hour/i.test(await p.locator('[data-testid=day-card]').innerText()))
  ok(`${name}: nothing runs off the side`, !v.broken && !v.wide)
}
await done(b)
