'use client'
// Samsung Internet repaints a light page in its own dark shades while the phone is in dark mode: our dark logo then sits on
// a dark page. It doesn't say so (the page is still told "light"), but the browser's own plain white turns dark, so that is
// what we look at. Other browsers do as we ask and leave our colours alone, so they are never touched.
import { useEffect, useState } from 'react'

export function browserDarkens() {
  try {
    if (!/SamsungBrowser/i.test(navigator.userAgent)) return false
    const probe = document.createElement('div')
    probe.style.cssText = 'position:absolute;width:0;height:0;color-scheme:light;background-color:canvas'
    document.body.appendChild(probe)
    const white = getComputedStyle(probe).backgroundColor.replace(/\s/g, '')
    probe.remove()
    return /^rgb/.test(white) && !/^rgba?\(255,255,255/.test(white)
  } catch { return false }
}

// Looked at again whenever the phone may have changed: coming back to the app, or dark mode going on or off.
export function useBrowserDarkens() {
  const [dark, setDark] = useState(false)
  useEffect(() => {
    const look = () => setDark(browserDarkens())
    look()
    const mode = window.matchMedia('(prefers-color-scheme: dark)')
    mode.addEventListener?.('change', look); window.addEventListener('focus', look); window.addEventListener('pageshow', look); document.addEventListener('visibilitychange', look)
    return () => { mode.removeEventListener?.('change', look); window.removeEventListener('focus', look); window.removeEventListener('pageshow', look); document.removeEventListener('visibilitychange', look) }
  }, [])
  return dark
}

export const SHOW_TIP = 'pt-samsung-tip'
