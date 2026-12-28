'use client'
import { useEffect } from 'react'
import Glyph from '@/components/ui/Glyph'
import Link from 'next/link'

// Sends the person on to My bookings. Done in the browser (not a server redirect) so WhatsApp, which doesn't run
// the page, still sees the preview. If the game was cancelled, say so rather than leaving them on a blank page.
export default function OpenGame({ found }: { found: boolean }) {
  useEffect(() => { if (found) window.location.replace('/mybookings') }, [found])
  return (
    <main className="min-h-screen grid place-items-center px-6 text-center" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <div data-testid="game-link">
        <div className="text-[34px]" aria-hidden><Glyph name="racket" /></div>
        {found ? (
          <>
            <p className="text-[17px] font-extrabold mt-2">Opening your game…</p>
            <Link href="/mybookings" className="inline-block mt-4 rounded-full px-5 py-2.5 font-extrabold" style={{ background: 'var(--lime)', color: '#0b1220' }}>Open My bookings</Link>
          </>
        ) : (
          <>
            <p className="text-[17px] font-extrabold mt-2" data-testid="game-link-gone">This game isn&apos;t on any more</p>
            <p className="text-[14px] mt-1" style={{ color: 'var(--text-muted)' }}>It may have been cancelled. Ask whoever sent the link.</p>
            <Link href="/book" className="inline-block mt-4 rounded-full px-5 py-2.5 font-extrabold" style={{ background: 'var(--lime)', color: '#0b1220' }}>Book a court</Link>
          </>
        )}
      </div>
    </main>
  )
}
