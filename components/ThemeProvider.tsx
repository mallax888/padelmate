'use client'

import { ThemeProvider as NextThemesProvider } from 'next-themes'
import { type ThemeProviderProps } from 'next-themes'
import { useBrowserDarkens } from '@/lib/browser-darkens'

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  // A browser that darkens the page itself gets our own dark theme, which is drawn for it. The person's own choice is kept
  // and comes back as soon as the browser stops.
  const darkens = useBrowserDarkens()
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      // Our own CSS sets color-scheme (light is "only light", dark is dark). Left on, next-themes writes a plain
      // "light" onto the page, which lets Android Chrome's "Darken websites" recolour the light theme.
      enableColorScheme={false}
      forcedTheme={darkens ? 'dark' : undefined}
      {...props}
    >
      {children}
    </NextThemesProvider>
  )
}


