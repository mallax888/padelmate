'use client'

import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { SHOW_TIP } from '@/lib/browser-darkens'

export default function ThemeToggle() {
  // resolvedTheme is what the page looks like now. theme is only the saved choice, which stays "system" until someone taps,
  // so a phone set to dark would read "light" here and the first tap would change nothing.
  const { resolvedTheme: chosen, forcedTheme, setTheme } = useTheme(), resolvedTheme = forcedTheme ?? chosen
  const [mounted, setMounted] = useState(false)

  useEffect(() => setMounted(true), [])
  if (!mounted) return null

  const isDark = resolvedTheme === 'dark'

  return (
    <button
      // While the browser darkens every page, light can't be shown: say what to change instead of doing nothing.
      onClick={() => forcedTheme ? window.dispatchEvent(new Event(SHOW_TIP)) : setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="relative inline-flex items-center justify-center w-10 h-10 rounded-lg transition-all duration-150 hover:bg-[var(--bg-raised)] text-[var(--text-muted)] hover:text-[var(--brand-primary-text)]"
    >
      {isDark ? (
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4"/>
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>
        </svg>
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
        </svg>
      )}
    </button>
  )
}
