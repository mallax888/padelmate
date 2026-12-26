// One look everywhere: no emoji standing in for icons next to words, no old filled status pills (status is a coloured
// dot and words), and every icon on a button is the colour of its words. Sweeps player and owner pages on an iPhone SE in
// dark mode, with every booking opened.
import { chromium, devices, open, ok, done } from './kit.mjs'
const PAGES = ['/home','/book','/mybookings','/play','/find-a-game','/tournaments','/leagues','/ladders','/lessons','/membership','/players','/gift','/record-match','/texts']
const PUBLIC = ['/', '/auth/login', '/auth/signup', '/auth/forgot-password', '/club', '/contact', '/terms', '/privacy', '/refunds', '/club-terms', '/gift/redeem', '/start']
const OWNER = ['/admin/today','/admin/money','/admin/setup','/admin/team','/admin/report','/admin/suggestions','/admin/clubs','/admin/starter','/platform','/platform/launch']
const b = await chromium.launch()
const out = []
const ALLOWED = [/emoji: © /, /pills: In \d+ (hrs?|mins?|days?)/, /emoji: Receipt ↗/, /icons: Viewing as/]
const scan = async (who, list, opts = { ...devices['iPhone SE'], colorScheme: 'dark' }) => {
  const { page } = await open(b, who, opts)
  for (const path of list) {
    try { await page.goto('http://localhost:3000' + path, { waitUntil: 'networkidle', timeout: 20000 }) } catch {}
    await page.waitForTimeout(500)
    // open every closed booking row so inner screens are swept too
    if (path === '/mybookings') { for (const el of await page.$$('[data-testid=booking-row], [data-testid=joined-row], [data-testid=regular-toggle]')) { await el.click().catch(() => {}); await page.waitForTimeout(150) } }
    const r = await page.evaluate(() => {
      const vis = e => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden'
      const res = { emoji: [], pills: [], icons: [] }
      const EMO = /\p{Extended_Pictographic}/u
      // emoji inside buttons, links, labels, headings and small text next to words
      for (const el of document.querySelectorAll('button, a, label, h1, h2, h3, span, div')) {
        if (!vis(el) || el.children.length > 3) continue
        const t = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()
        if (t && EMO.test(t.replace(/[©®™]/g, '')) && t.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\s]/gu, '').length > 1) res.emoji.push(t.slice(0, 50))
      }
      // pill-shaped status labels with a filled background
      const WORDS = /^(paid|due|unpaid|owes?|pending|confirmed|cancelled|refunded|skipped|later|waiting|full|open|live|to pay|\d+ to pay|all paid|not paid|in|out|done)\b/i
      for (const el of document.querySelectorAll('span, div')) {
        if (!vis(el) || el.children.length > 1) continue
        const cs = getComputedStyle(el), r = el.getBoundingClientRect()
        const t = el.textContent.trim()
        if (r.height > 0 && r.height < 30 && parseFloat(cs.borderRadius) >= 9 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && WORDS.test(t) && !el.closest('[data-testid=booking-chip],[data-testid=joined-chip],[data-testid=week-status]')) res.pills.push(t.slice(0, 30))
      }
      // icons in buttons whose colour differs from the words
      for (const s of document.querySelectorAll('button svg, a svg')) {
        if (!vis(s)) continue
        const btn = s.closest('button, a'); const word = getComputedStyle(btn).color
        const st = s.getAttribute('stroke'); const c = !st || st === 'currentColor' || st === 'none' ? null : st
        const fill = s.getAttribute('fill')
        if (c && !btn.textContent.trim() === false && btn.textContent.trim().length > 1) { const tmp = document.createElement('i'); tmp.style.color = c; document.body.appendChild(tmp); const rgb = getComputedStyle(tmp).color; tmp.remove(); if (rgb !== word) res.icons.push(`${btn.textContent.trim().slice(0, 24)} (${c})`) }
      }
      return res
    })
    for (const k of ['emoji', 'pills', 'icons']) for (const x of new Set(r[k])) out.push(`${who ?? 'visitor'} ${path} · ${k}: ${x}`)
  }
}
await scan('alice', PAGES); await scan('owner', OWNER)
// Light mode and a computer screen too, plus the front desk, and pages anyone can open without logging in.
await scan('alice', PAGES, { viewport: { width: 1440, height: 900 }, colorScheme: 'light' })
await scan('desk', ['/admin/today', '/admin/setup', '/home', '/mybookings'])
await scan(null, PUBLIC)
const found = [...new Set(out)].filter(x => !ALLOWED.some(r => r.test(x)))
ok('No emoji icons, old status pills or odd-coloured icons on any page', found.length === 0, found.join(' | '))
await done(b)
