// Home ticket buttons: Chat and Edit are see-through pills with words; Directions and Calendar have white icons; on a
// crowded row the words drop to icons rather than running off the ticket, at every phone width.
import { chromium, open, visit, ok, done } from './kit.mjs'
const b = await chromium.launch()
const errors = []
for (const w of [320, 360, 375, 414]) {
  const o = await open(b, 'alice', { viewport: { width: w, height: 760 } })
  await visit(o.page, '/home'); await o.page.waitForTimeout(700)
  const r = await o.page.evaluate(() => {
    const row = document.querySelector('[data-testid=ticket-row]'); const box = row.getBoundingClientRect()
    const spill = [...row.querySelectorAll('a, button')].some(k => k.getBoundingClientRect().right > box.right + 1)
    const words = [...row.querySelectorAll('.fit-word')].map(e => getComputedStyle(e).display !== 'none')
    const icons = [...document.querySelectorAll('[data-testid=next-game-actions] [data-testid=directions] svg, [data-testid=next-game-actions] [data-testid=add-to-calendar] svg')].map(s => s.getAttribute('stroke'))
    const chat = getComputedStyle(row.querySelector('[data-testid=home-chat]')).backgroundColor
    return { spill, words, icons, chat, tight: row.hasAttribute('data-tight'), page: document.documentElement.scrollWidth > innerWidth + 1 }
  })
  ok(`${w}px: nothing runs off the ticket or the page`, !r.spill && !r.page, JSON.stringify(r))
  // Words show whenever there's room; a crowded row (more players) drops them to icons, never half and half.
  ok(`${w}px: Chat and Edit show their words unless the row is full`, r.words.length === 2 && (r.tight ? r.words.every(x => !x) : r.words.every(Boolean)), JSON.stringify(r))
  if (w === 414) ok('414px: words show', r.words.every(Boolean), JSON.stringify(r.words))
  if (w === 375) {
    ok('Directions and Calendar icons are white', r.icons.length === 2 && r.icons.every(c => c === '#ffffff'), r.icons.join(','))
    ok('Chat is a see-through pill, not solid white', /rgba\(255, 255, 255, 0\.16\)/.test(r.chat), r.chat)
  }
  errors.push(...o.errors)
}
// Open play cards: on a narrow phone the Join / Ask buttons move down a line rather than off the card.
for (const [who, w] of [['cara', 375], ['cara', 320], ['ben', 375]]) {
  const o = await open(b, who, { viewport: { width: w, height: 760 } })
  await visit(o.page, '/find-a-game'); await o.page.waitForTimeout(900)
  const off = await o.page.evaluate(() => [...document.querySelectorAll('[data-testid=game-row]')].flatMap(row => {
    const card = row.closest('[data-testid=game-card], article, li, section') ?? row.parentElement
    const box = card.getBoundingClientRect()
    return [...row.querySelectorAll('a, button')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1) }).map(el => el.innerText.trim() || el.getAttribute('aria-label'))
  }))
  ok(`${who} ${w}px open play: every button stays on its card`, off.length === 0, off.join(', '))
  errors.push(...o.errors)
}
ok('No page errors', errors.length === 0, errors.join(' | '))
await done(b)
