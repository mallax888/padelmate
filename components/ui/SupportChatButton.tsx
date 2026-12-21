'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

declare global {
  interface Window {
    Tawk_API?: { toggle?: () => void }
  }
}

export default function SupportChatButton() {
  // The page keeps room for a scrollbar on the right (so pages never jump sideways), so the bubble's real gap from the
  // right edge of the window can be wider than 24px. Measure that real gap and use it for the bottom too, so the
  // bubble is the same distance from the side and the bottom on every computer.
  const ref = useRef<HTMLButtonElement>(null)
  const [bottom, setBottom] = useState(24)
  useEffect(() => {
    const measure = () => {
      const el = ref.current
      if (!el || !el.offsetWidth) return
      const sideGap = Math.round(window.innerWidth - el.getBoundingClientRect().right)
      setBottom(Math.max(24, sideGap))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  // Not on the club TV screens (/tv and /t/…/tv): nobody is there to chat, and it sits on the scores.
  const path = usePathname() ?? ''
  if (path === '/tv' || /^\/t\/[^/]+\/tv$/.test(path)) return null
  return (
    <button
      ref={ref}
      onClick={() => window.Tawk_API?.toggle?.()}
      aria-label="Open support chat"
      className="support-chat-float hidden md:flex fixed items-center justify-center rounded-full"
      style={{
        right: 24,
        bottom,
        width: 52,
        height: 52,
        zIndex: 45,
        background: 'var(--brand-primary)',
        color: 'var(--brand-primary-on)',
        boxShadow: 'var(--glow-primary)',
        border: '1px solid var(--brand-primary)',
      }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
      </svg>
    </button>
  )
}
