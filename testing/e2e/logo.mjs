// The PadelTech logo (the words, lime swooshes and its ball) everywhere the name used to be spelled out, the right
// version for light and dark screens, and the full PadelTech logo as the app icon.
import { chromium, open, visit, ok, done, BASE } from './kit.mjs'
const b = await chromium.launch()
const loaded = page => page.evaluate(() => [...document.querySelectorAll('[data-testid=logo] img')].filter(i => i.offsetParent).map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.getBoundingClientRect().width })))

const a = await open(b, null, { viewport: { width: 1280, height: 800 } })
await visit(a.page, '/'); await a.page.waitForTimeout(600)
let shown = await loaded(a.page)
ok('Front page: the logo shows (white words on the dark page)', shown.length >= 1 && shown.every(x => x.ok) && shown.some(x => /logo-dark/.test(x.src)), JSON.stringify(shown))

const p = await open(b, 'alice', { viewport: { width: 1280, height: 800 } })
await visit(p.page, '/home'); await p.page.waitForTimeout(500)  // players now open on LET'S PLAY; the menu is on Home
const dark = await p.page.evaluate(() => document.documentElement.classList.contains('dark'))
shown = await loaded(p.page)
ok('Menu: exactly one version of the logo shows, matching light or dark', shown.length === 1 && shown[0].ok && (dark ? /logo-dark/ : /logo-light/).test(shown[0].src), JSON.stringify({ dark, shown }))
// Speed: the app uses the small WebP copies (emails keep the PNGs), and only the version on screen downloads.
// (Fresh, with nothing saved: the sign-in page shows the white version on its blue panel, so it'd be in the cache.)
const cdp = await p.ctx.newCDPSession(p.page); await cdp.send('Network.enable'); await cdp.send('Network.clearBrowserCache'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
const fetched = []; const onReq = r => { if (/\/brand\/logo-/.test(r.url())) fetched.push(r.url()) }
p.page.on('request', onReq); await visit(p.page, '/home'); await p.page.waitForTimeout(800); p.page.off('request', onReq)
await cdp.send('Network.setCacheDisabled', { cacheDisabled: false }); await cdp.detach()
const sizes = await Promise.all(['logo-dark.webp', 'logo-light.webp'].map(async f => (await (await fetch(`${BASE}/brand/${f}`)).arrayBuffer()).byteLength))
ok('Speed: the logo is the small copy, under 40 kB', sizes.every(n => n > 2000 && n < 40000), JSON.stringify(sizes))
ok('…and only the version on screen is downloaded', fetched.length === 1 && fetched.every(n => n.endsWith('.webp')) && (dark ? /logo-dark/ : /logo-light/).test(fetched[0]), JSON.stringify(fetched))
await p.page.evaluate(() => document.documentElement.classList.toggle('dark'))
shown = await loaded(p.page)
ok('…and switching light/dark swaps it', shown.length === 1 && (!dark ? /logo-dark/ : /logo-light/).test(shown[0].src), JSON.stringify(shown))
ok('…and it fits inside the menu', await p.page.evaluate(() => { const a = document.querySelector('aside a'); return !!a && a.scrollWidth <= a.clientWidth + 1 }))

const m = await open(b, 'alice', { viewport: { width: 390, height: 844 } })
await visit(m.page, '/'); await m.page.waitForTimeout(500)
shown = await loaded(m.page)
ok('Phone: the logo shows in the top bar', shown.length === 1 && shown[0].ok && shown[0].w > 60 && shown[0].w < 200, JSON.stringify(shown))
ok('…and nothing is wider than the phone', await m.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))

const man = await (await fetch(`${BASE}/manifest.json`)).json()
const icons = await Promise.all(man.icons.map(async i => ({ src: i.src, status: (await fetch(BASE + i.src)).status })))
ok('App icon: the full PadelTech logo, every size there', man.name === 'PadelTech' && icons.length === 4 && icons.every(i => /-v7-/.test(i.src) && i.status === 200), JSON.stringify(icons))
const head = await a.page.evaluate(() => document.querySelector('link[rel=apple-touch-icon]')?.getAttribute('href'))
ok('…and on iPhones', /apple-touch-icon-v7/.test(head ?? '') && (await fetch(BASE + head)).status === 200, head)

await visit(a.page, '/c/auckland-takapuna/poster?look=lime')
const posterLogo = await a.page.locator('[data-testid=poster] [data-testid=logo]').getAttribute('src').catch(() => '')
ok('Poster: the lime look uses the one-colour logo', /logo-ink/.test(posterLogo ?? ''), posterLogo)
ok('No page errors', [a, p, m].every(x => x.errors.length === 0), [...a.errors, ...p.errors, ...m.errors].join(' | '))
await done(b)
