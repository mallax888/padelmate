// Phone speed check: loads each main page on a mid-range phone over slow 4G (like Lighthouse's mobile test:
// 150 ms delay, 1.6 Mbps down, CPU 4x slower) with nothing cached, and reports what it downloads and how long
// until the main content shows. Not part of run.sh (timings vary); run by hand: node testing/speed.mjs
import { chromium, devices, open, BASE } from './e2e/kit.mjs'
const PAGES = { null: ['/', '/auth/login'], alice: ['/home', '/book', '/mybookings', '/find-a-game'], owner: ['/admin/today'] }
const RUNS = Number(process.env.RUNS ?? 2)
const browser = await chromium.launch()
const rows = []
for (const [who, paths] of Object.entries(PAGES)) {
  const { ctx, page } = await open(browser, who === 'null' ? null : who, { ...devices['Pixel 7'] })
  for (const path of paths) {
    const samples = []
    for (let i = 0; i < RUNS; i++) {
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Network.enable'); await cdp.send('Network.clearBrowserCache'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      const sizes = { js: 0, css: 0, img: 0, font: 0, doc: 0, other: 0 }
      cdp.on('Network.loadingFinished', e => { const t = types.get(e.requestId) ?? 'other'; sizes[t] = (sizes[t] ?? 0) + e.encodedDataLength })
      const types = new Map()
      cdp.on('Network.responseReceived', e => types.set(e.requestId, ({ Script: 'js', Stylesheet: 'css', Image: 'img', Font: 'font', Document: 'doc' })[e.type] ?? 'other'))
      await page.addInitScript(() => { window.__lcp = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true }) })
      const t0 = Date.now()
      await page.goto(BASE + path, { waitUntil: 'load', timeout: 120000 })
      const load = Date.now() - t0
      await page.waitForTimeout(1500)
      const m = await page.evaluate(() => ({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0, lcp: window.__lcp, ttfb: performance.getEntriesByType('navigation')[0]?.responseStart ?? 0 }))
      samples.push({ ...m, load, ...sizes })
      await cdp.detach()
    }
    const med = k => { const v = samples.map(s => s[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)] }
    rows.push({ page: path, 'server(s)': (med('ttfb') / 1000).toFixed(1), 'first paint(s)': (med('fcp') / 1000).toFixed(1), 'main content(s)': (med('lcp') / 1000).toFixed(1), 'ready(s)': (med('load') / 1000).toFixed(1), 'JS kB': Math.round(med('js') / 1024), 'img kB': Math.round(med('img') / 1024), 'font kB': Math.round(med('font') / 1024), 'total kB': Math.round(['js', 'css', 'img', 'font', 'doc', 'other'].reduce((a, k) => a + med(k), 0) / 1024) })
  }
  await ctx.close()
}
console.table(rows)
await browser.close()
