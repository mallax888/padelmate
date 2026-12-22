import NativeAppBridge from '@/components/ui/NativeAppBridge'
import type { Metadata, Viewport } from 'next'
import SamsungTip from '@/components/ui/SamsungTip'
import { Inter, Manrope } from 'next/font/google'
import './globals.css'
import { Toaster } from 'react-hot-toast'
import AuthProvider from '@/components/ui/AuthProvider'
import { ThemeProvider } from '@/components/ThemeProvider'
import { createServerClient } from '@/lib/supabase-server'
import Script from 'next/script'
import SupportChatButton from '@/components/ui/SupportChatButton'
import AskHost from '@/components/ui/AskHost'
import ThemeColorSync from '@/components/ui/ThemeColorSync'
import ClubsRegistry from '@/components/ClubsRegistry'
import { syncClubs } from '@/lib/clubs-sync'
import NavDepth from '@/components/ui/NavDepth'

// --font-body lets a style ask for Inter by name: the font loads under a made-up family name, so a plain 'Inter' falls back to Arial.
const inter = Inter({ subsets: ['latin'], variable: '--font-body' })
const manrope = Manrope({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-display' })

export const metadata: Metadata = {
  title: { default: 'PadelTech - BOOK. PLAY. CONNECT.', template: '%s | PadelTech' },
  description: 'Book courts, find a game and meet players. Clubs run bookings, payments and their team in one place.',
  manifest: '/manifest.json',
  // The picture shown when a link is shared (WhatsApp, Messages, Facebook): the PadelTech logo, as in the app.
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://padelclub-nz.vercel.app'),
  openGraph: { title: 'PadelTech - BOOK. PLAY. CONNECT.', description: 'Book courts, find a game and meet players. Clubs run bookings, payments and their team in one place.', siteName: 'PadelTech', type: 'website', images: [{ url: '/og-padeltech.png', width: 800, height: 800, alt: 'PadelTech' }] },
  twitter: { card: 'summary', images: ['/og-padeltech.png'] },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'PadelTech',
  },
  other: {
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'black-translucent',
    'apple-mobile-web-app-title': 'PadelTech',
  },
}

// A single static theme-color doesn't track the auto light/dark switch --
// Android was showing a dark status/address bar over a light-mode page.
// These two, media-matched, keep the browser chrome colour in sync with
// --bg-base in each theme (app/globals.css).
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F1F3F6' },
    { media: '(prefers-color-scheme: dark)', color: '#262B31' },
  ],
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const supabase = createServerClient()
  // Clubs approved since this copy of the app was built: added to the server's club list, and handed to the phone
  // (ClubsRegistry, first in the page so everything after it sees them).
  const [{ data: { session } }, newClubs] = await Promise.all([supabase.auth.getSession(), syncClubs()])
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="light dark" />
        {/* Dark Reader style extensions and "night mode" add-ons (Android Firefox, Kiwi, Samsung Internet) respect this: the app has its own dark theme. */}
        <meta name="darkreader-lock" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon-v7.png" />
        <link rel="icon" href="/icons/icon-v7-192.png" type="image/png" />
      </head>
      <body className={`${inter.className} ${inter.variable} ${manrope.variable}`}>
        <ClubsRegistry clubs={newClubs} />
        <NativeAppBridge />
        <ThemeProvider defaultTheme="system" enableSystem>
          <ThemeColorSync />
          <AuthProvider session={session}>
            {children}
            <Toaster position="bottom-right" containerClassName="app-toaster" containerStyle={{ right: 130, bottom: 30 }}
              toastOptions={{ style: { borderRadius: '8px', background: 'var(--bg-surface)', borderWidth: '1px', borderColor: 'var(--brand-primary)', color: 'var(--text-primary)', fontSize: '14px' } }} />
            <Script id="tawkto" strategy="lazyOnload" dangerouslySetInnerHTML={{ __html: `var Tawk_API=Tawk_API||{}; Tawk_API.onLoad=function(){ Tawk_API.hideWidget(); };(function(){var s1=document.createElement("script"),s0=document.getElementsByTagName("script")[0];s1.async=true;s1.src="https://embed.tawk.to/6a3ef2c035bb181d4aa8b900/1js2u8gj8";s1.charset="UTF-8";s1.setAttribute("crossorigin","*");s0.parentNode.insertBefore(s1,s0);})();` }} />
            <SupportChatButton />
            <AskHost />
            <SamsungTip />
            <NavDepth />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}



