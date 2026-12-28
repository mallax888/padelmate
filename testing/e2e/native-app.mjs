// Inside the iPhone app (a stand-in for the app framework, window.Capacitor): log in offers Sign in with Apple instead
// of Google; turning on reminders hands the phone's alert code to the server; tapping an alert opens its page.
// On the plain website none of that appears.
import { chromium, devices, open, ok, done, PEOPLE, BASE } from './kit.mjs'
import { execFileSync } from 'node:child_process'
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5434', '-U', 'postgres', '-d', 'padel', '-At', '-c', q]).toString().trim()
const TOKEN = 'a1b2c3d4'.repeat(8)
sql(`delete from native_push_tokens where token = '${TOKEN}'`)
const fakeApp = token => {
  const listeners = {}
  window.__tap = url => (listeners.pushNotificationActionPerformed ?? []).forEach(f => f({ notification: { data: { url } } }))
  window.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => 'ios',
    Plugins: {
      PushNotifications: {
        _granted: false,
        async checkPermissions() { return { receive: this._granted ? 'granted' : 'prompt' } },
        async requestPermissions() { this._granted = true; return { receive: 'granted' } },
        async register() { setTimeout(() => (listeners.registration ?? []).forEach(f => f({ value: token })), 50) },
        addListener(name, f) { (listeners[name] ??= []).push(f); return { remove() {} } },
      },
      SignInWithApple: { async authorize() { throw new Error('The user canceled the authorization attempt (1001)') } },
    },
  }
}
const b = await chromium.launch()

// The plain website: Google, no Apple.
const web = await b.newContext(devices['iPhone SE']); const wp = await web.newPage()
await wp.goto(BASE + '/auth/login', { waitUntil: 'networkidle' })
ok('Website: Continue with Google, and no Apple button', await wp.locator('[data-testid=google-button]').count() === 1 && await wp.locator('[data-testid=apple-button]').count() === 0)
const aasa = await fetch(BASE + '/.well-known/apple-app-site-association')
const aj = await aasa.json().catch(() => null)
ok('The site vouches for the iPhone app (apple-app-site-association)', aasa.status === 200 && Array.isArray(aj?.webcredentials?.apps) && !!aj?.applinks)
await web.close()

// The iPhone app.
const app = await b.newContext(devices['iPhone SE']); await app.addInitScript(fakeApp, TOKEN); const ap = await app.newPage()
await ap.goto(BASE + '/auth/login', { waitUntil: 'networkidle' }); await ap.waitForTimeout(500)
ok('App: Sign in with Apple, and no Google button', await ap.locator('[data-testid=apple-button]').count() === 1 && await ap.locator('[data-testid=google-button]').count() === 0)
await ap.locator('[data-testid=apple-button]').click(); await ap.waitForTimeout(600)
ok('…closing Apple’s sheet just leaves you on log in (no error)', /\/auth\/login/.test(ap.url()) && await ap.locator('[role=status]').filter({ hasText: /Could not sign in/ }).count() === 0)
await ap.goto(`${BASE}/auth/login?with=email`); await ap.fill('#login-email', PEOPLE.alice.email); await ap.fill('input[type=password]', 'pw12345678')
await ap.click('button[type=submit]'); await ap.waitForURL(u => !u.pathname.startsWith('/auth'), { timeout: 30000 })
ok('…email log in still works in the app', !/\/auth/.test(ap.url()))
await ap.goto(BASE + '/mybookings?payment=success', { waitUntil: 'networkidle' })
const pill = ap.locator('[data-testid=reminders-pill] button', { hasText: /Turn on/ })
await pill.waitFor({ timeout: 8000 }).catch(() => {})
ok('App: the reminders prompt offers to turn alerts on', await pill.count() === 1)
await pill.click().catch(() => {}); await ap.waitForTimeout(1500)
ok('…turning them on gives the server this phone’s alert code', sql(`select count(*) from native_push_tokens where token = '${TOKEN}' and user_id = '${PEOPLE.alice.id}' and platform = 'ios'`) === '1')
await ap.evaluate(() => window.__tap('/find-a-game')); await ap.waitForURL(u => u.pathname === '/find-a-game', { timeout: 8000 }).catch(() => {})
ok('Tapping an alert opens the page it is about', new URL(ap.url()).pathname === '/find-a-game')
await app.close()
sql(`delete from native_push_tokens where token = '${TOKEN}'`)
await done(b)
