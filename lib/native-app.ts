'use client'
// Inside the PadelTech iPhone app (mobile/: a native shell that shows this website) the page can use a few phone
// features through the app framework (Capacitor), which puts them on window.Capacitor. On the plain website none of
// this exists, so every helper here quietly does nothing.

type Plugins = Record<string, any>
const cap = (): { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: Plugins } | null =>
  typeof window === 'undefined' ? null : ((window as any).Capacitor ?? null)

export const isNativeApp = (): boolean => !!cap()?.isNativePlatform?.()
export const nativePlatform = (): 'ios' | 'android' | null => {
  const p = cap()?.getPlatform?.()
  return p === 'ios' || p === 'android' ? p : null
}
export const plugin = (name: string): any | null => (isNativeApp() ? cap()?.Plugins?.[name] ?? null : null)

// Sign in with Apple is offered in the iPhone app once it's set up in Supabase (NEXT_PUBLIC_APPLE_SIGNIN = "on").
export const appleInApp = (): boolean => nativePlatform() === 'ios' && process.env.NEXT_PUBLIC_APPLE_SIGNIN === 'on'

// Phone alerts in the app: ask once, then hand Apple's device token to the server (app/api/push/native).
export async function nativePushState(): Promise<'subscribed' | 'available' | 'denied' | 'unsupported'> {
  const push = plugin('PushNotifications')
  if (!push) return 'unsupported'
  try {
    const { receive } = await push.checkPermissions()
    // Turned off in the app (iPhone's own switch may still be on): stays off until they turn it on again.
    if (receive === 'granted' && alertsOff()) return 'available'
    if (receive === 'granted') { void registerNativePush(); return 'subscribed' }
    return receive === 'denied' ? 'denied' : 'available'
  } catch { return 'unsupported' }
}

const TOKEN_KEY = 'pt-push-token', OFF_KEY = 'pt-alerts-off'
const alertsOff = (): boolean => { try { return localStorage.getItem(OFF_KEY) === '1' } catch { return false } }
export const setNativeAlertsOff = (off: boolean) => { try { if (off) localStorage.setItem(OFF_KEY, '1'); else localStorage.removeItem(OFF_KEY) } catch { /* no storage */ } }
// Stop alerts to this phone for whoever is logged in (turned off, or logging out).
export async function dropNativePush(): Promise<void> {
  let token: string | null = null
  try { token = localStorage.getItem(TOKEN_KEY) } catch { /* no storage */ }
  if (token) await fetch('/api/push/native', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
}

let listening = false
export async function registerNativePush(ask = false): Promise<'subscribed' | 'denied' | 'failed'> {
  const push = plugin('PushNotifications')
  if (!push) return 'failed'
  try {
    let { receive } = await push.checkPermissions()
    if (receive !== 'granted' && ask) receive = (await push.requestPermissions()).receive
    if (receive !== 'granted') return 'denied'
    const token = await new Promise<string | null>(resolve => {
      const done = (t: string | null) => resolve(t)
      push.addListener('registration', (t: { value: string }) => done(t.value))
      push.addListener('registrationError', () => done(null))
      push.register()
      setTimeout(() => done(null), 10000)
    })
    if (!token) return 'failed'
    try { localStorage.setItem(TOKEN_KEY, token) } catch { /* no storage */ }
    const res = await fetch('/api/push/native', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, platform: nativePlatform() }) })
    return res.ok ? 'subscribed' : 'failed'
  } catch { return 'failed' }
}

// Tapping an alert opens the page it's about (the server puts the address in `url`).
export function listenForAlertTaps() {
  const push = plugin('PushNotifications')
  if (!push || listening) return
  listening = true
  push.addListener('pushNotificationActionPerformed', (a: { notification?: { data?: { url?: string } } }) => {
    const url = a?.notification?.data?.url
    if (url && url.startsWith('/')) window.location.href = url
  })
}
