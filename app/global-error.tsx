'use client'

import * as Sentry from '@sentry/nextjs'
import { useEffect, useState } from 'react'
import { HEAL_KEY, healable, mayHeal } from '@/lib/self-heal'

// Replaces the root layout entirely when a render error escapes every other
// boundary, so it has to bring its own <html> and <body> and can't use the
// theme provider -- hence the inline media query rather than theme tokens.
// Before this existed, the same situation produced Next.js's default blank
// error page and no record anywhere that it had happened.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  // Reported either way. A crash that a reload always fixes reloads by itself, with nothing shown in between.
  const [healing] = useState(() => { try { return healable(error?.message, error?.name) && mayHeal(sessionStorage.getItem(HEAL_KEY), Date.now()) } catch { return false } })
  useEffect(() => {
    Sentry.captureException(error)
    if (!healing) return
    try { sessionStorage.setItem(HEAL_KEY, String(Date.now())) } catch { return }
    window.location.reload()
  }, [error, healing])

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, -apple-system, sans-serif' }}>
        <style>{`
          :root { color-scheme: light dark; --bg: #F1F3F6; --fg: #0F151C; --muted: #4A5663; --accent: #1B57A6; --on-accent: #FFFFFF; }
          @media (prefers-color-scheme: dark) {
            :root { --bg: #262B31; --fg: #F7F8FA; --muted: #BBC3CC; --accent: #86BBF7; --on-accent: #021226; }
          }
          body { background: var(--bg); color: var(--fg); }
        `}</style>
        <main style={{
          minHeight: '100vh', display: healing ? 'none' : 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center',
        }}>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>Something went wrong</h1>
          <p style={{ fontSize: 14, lineHeight: 1.6, margin: 0, maxWidth: 380, color: 'var(--muted)' }}>
            Your bookings and payments are safe. Reloading usually sorts it — if it keeps
            happening, get in touch and we&apos;ll take a look.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              marginTop: 6, padding: '11px 22px', borderRadius: 11, border: 'none',
              background: 'var(--accent)', color: 'var(--on-accent)',
              fontSize: 14, fontWeight: 700, cursor: 'pointer',
            }}
          >
            Reload
          </button>
          {error.digest && (
            <code style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{error.digest}</code>
          )}
        </main>
      </body>
    </html>
  )
}
