'use client'

import { useEffect } from 'react'
import { useTheme } from 'next-themes'

const THEME_COLORS = { light: '#F1F3F6', dark: '#262B31' }

// The static media-matched theme-color tags in layout.tsx only track the
// device's OS-level light/dark setting -- if someone manually overrides the
// theme with the in-app toggle, resolvedTheme diverges from that, so this
// keeps the browser chrome (Android status/address bar) in sync with
// whichever theme is actually rendered, not just the OS default.
export default function ThemeColorSync() {
  const { resolvedTheme: chosen, forcedTheme } = useTheme(), resolvedTheme = forcedTheme ?? chosen

  useEffect(() => {
    if (resolvedTheme !== 'light' && resolvedTheme !== 'dark') return
    let meta = document.querySelector('meta[name="theme-color"]:not([media])') as HTMLMetaElement | null
    if (!meta) {
      meta = document.createElement('meta')
      meta.setAttribute('name', 'theme-color')
      document.head.appendChild(meta)
    }
    meta.setAttribute('content', THEME_COLORS[resolvedTheme])
    // The color-scheme tag in layout.tsx stays "light dark": Samsung Internet reads it to learn that we have a dark theme of
    // our own, and darkens a site that says it hasn't. Which one is showing is said in globals.css.
  }, [resolvedTheme])

  return null
}
