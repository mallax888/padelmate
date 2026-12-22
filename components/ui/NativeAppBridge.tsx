'use client'
import { useEffect } from 'react'
import { isNativeApp, listenForAlertTaps, nativePushState, plugin } from '@/lib/native-app'

// In the iPhone app: open the right page when an alert is tapped, and keep this phone's alert token up to date
// (only if alerts were already allowed; asking happens from the reminders prompt). Nothing on the plain website.
export default function NativeAppBridge() {
  useEffect(() => {
    if (!isNativeApp()) return
    document.documentElement.dataset.nativeApp = 'yes'
    listenForAlertTaps()
    void nativePushState()
    // A PadelTech link tapped in WhatsApp or Mail opens the app (apple-app-site-association): go to that page.
    plugin('App')?.addListener('appUrlOpen', (e: { url?: string }) => {
      try { const u = new URL(e?.url ?? ''); if (u.pathname) window.location.href = u.pathname + u.search } catch { /* not a link we know */ }
    })
  }, [])
  return null
}
