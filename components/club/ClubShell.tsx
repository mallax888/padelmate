import Link from 'next/link'
import { Logo } from '@/components/ui/BrandMark'
import type { ReactNode } from 'react'

// The frame shared by the club-side entry pages (start a club, club log in, accept an invite).
export default function ClubShell({ children, wide = false, back = { href: '/', label: 'Back' } }: { children: ReactNode; wide?: boolean | 'xl'; back?: { href: string; label: string } }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10"
      style={{ background: 'radial-gradient(circle at 50% 0%, var(--brand-primary-muted), var(--bg-base) 60%)' }}>
      <div className={`w-full ${wide === 'xl' ? 'max-w-5xl' : wide ? 'max-w-2xl' : 'max-w-md'}`}>
        {/* Always a way back (the front page unless the page says otherwise). */}
        <Link href={back.href} className="inline-flex items-center text-[13px] font-extrabold mb-3" style={{ color: 'var(--brand-primary-text)', minHeight: 32 }} data-testid="club-back">‹ {back.label}</Link>
        <div className="mb-6 text-center">
          <Link href="/" className="inline-flex items-center justify-center gap-2.5" aria-label="PadelTech for clubs">
            <Logo height={64} />
            <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-subtle)' }}>for clubs</span>
          </Link>
        </div>
        {children}
      </div>
    </div>
  )
}

export const clubCard = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
