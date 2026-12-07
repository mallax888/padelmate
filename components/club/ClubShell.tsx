import Link from 'next/link'
import { PadelBall } from '@/components/ui/BrandMark'
import type { ReactNode } from 'react'

// The frame shared by the club-side entry pages (start a club, club log in, accept an invite).
export default function ClubShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10"
      style={{ background: 'radial-gradient(circle at 50% 0%, var(--brand-primary-muted), var(--bg-base) 60%)' }}>
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="mb-6 text-center">
          <Link href="/" className="inline-flex items-center justify-center gap-2.5" aria-label="PadelTech for clubs">
            <PadelBall size={36} />
            <span style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              PADEL<span style={{ color: 'var(--brand-primary-text)' }}>TECH</span>
            </span>
            <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-subtle)' }}>for clubs</span>
          </Link>
        </div>
        {children}
      </div>
    </div>
  )
}

export const clubCard = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
