// Samsung Internet repaints a light page dark while telling it the phone is light, and takes no notice when the page asks it
// not to. The same is done here with Chrome's own "darken websites" and our say-so taken out of the styles.
import { chromium, open, ok, done, BASE } from './kit.mjs'
const UA = v => `Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) ${v}Chrome/125.0.0.0 Mobile Safari/537.36`
const SAMSUNG = UA('SamsungBrowser/28.0 '), phone = { viewport: { width: 369, height: 715 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' }
const DARKENS = { args: ['--blink-settings=forceDarkModeEnabled=true', '--enable-features=WebContentsForceDark'] }
const pic = async (p, name) => { if (process.env.SHOT) console.log(`PIC|${name}.png|${(await p.screenshot()).toString('base64')}`) }
// What is really painted at a point, and how bright it is (0 black, 255 white).
const bright = async (p, sel, at = 'min') => p.evaluate(async ([d, r, at]) => {
  const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const x = k.getContext('2d'); x.drawImage(i, 0, 0)
  const px = x.getImageData(0, 0, i.width, i.height).data, l = []; for (let n = 0; n < px.length; n += 4) l.push(.3 * px[n] + .59 * px[n + 1] + .11 * px[n + 2]); return Math.round(at === 'max' ? Math.max(...l) : Math.min(...l))
}, [(await p.locator(sel).first().screenshot()).toString('base64'), 0, at])
const theme = p => p.evaluate(() => document.documentElement.classList.contains('dark') ? 'dark' : 'light')
const LOGO = 'header a[href="/home"]:visible, nav a[href="/home"]:has(svg, img):visible'
const go = async (b, ua, deaf) => {
  const s = await open(b, null, { ...phone, userAgent: ua })
  if (deaf) await s.ctx.route('**/*.css*', async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/color-scheme:\s*(only light|dark|light)/g, 'x-scheme:$1') }) })
  const p = s.page; await p.goto(`${BASE}/auth/login?with=email`); await p.fill('#login-email', 'alice@test.nz'); await p.fill('input[type=password]', 'pw12345678')
  await p.click('button[type=submit]'); await p.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 }); await p.goto(BASE + '/home', { waitUntil: 'load' }); await p.waitForTimeout(1200)
  return s
}
const tip = p => p.locator('[data-testid=samsung-tip]')
const d = await chromium.launch(DARKENS), n = await chromium.launch()
await Promise.all([
  (async () => {
    const { page: p, errors } = await go(d, SAMSUNG, true); const head = 'header:visible, nav:visible'
    ok('Samsung darkening: the app is in its own dark look', await theme(p) === 'dark'); await tip(p).waitFor(); ok('Samsung darkening: the tip says how to get the full colours', true); await pic(p, 'sam-tip')
    await tip(p).getByLabel('Close').click(); await p.waitForTimeout(300); await pic(p, 'sam-home')
    const b = await bright(p, LOGO, 'max'); ok('Samsung darkening: the logo is light enough to read', b > 200, `brightest ${b}`)
    await p.reload(); await p.waitForTimeout(1200); ok('Samsung darkening: the tip is shown once', await tip(p).count() === 0)
    await p.getByLabel('Switch to light mode').first().click(); ok('Samsung darkening: the light button says what to change', await tip(p).isVisible()); ok('Samsung darkening: no choice was saved for them', await p.evaluate(() => localStorage.getItem('theme')) !== 'dark'); ok('Samsung darkening: no errors', !errors.length, errors[0])
  })(),
  (async () => { const { page: p } = await go(n, SAMSUNG); ok('Samsung in light mode: stays light, no tip', await theme(p) === 'light' && await tip(p).count() === 0); await p.getByLabel('Switch to dark mode').first().click(); ok('Samsung in light mode: the switch works', await theme(p) === 'dark') })(),
  (async () => { const { page: p } = await go(d, UA('')); ok('Chrome darkening: stays light, no tip', await theme(p) === 'light' && await tip(p).count() === 0); const b = await bright(p, 'a:has-text("Book a court"):visible, button:has-text("Book a court"):visible', 'max'); ok('Chrome darkening: our colours are left alone', b > 200, `brightest ${b}`); ok('Chrome: told we have both looks', await p.locator('meta[name="color-scheme"]').getAttribute('content') === 'light dark'); await pic(p, 'chrome-home') })(),
])
await d.close(); await done(n)
