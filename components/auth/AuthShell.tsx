'use client'
// The frame every sign-in screen sits in (log in, sign up, forgot password, new password).
// On a phone: one column, the PadelTech mark and a heading, then the form. On a computer: a split screen, the club
// (or PadelTech) in blue on the left with three reasons to play, the form on the right.
import { CalendarIcon, SplitIcon, TrophyIcon } from '@/components/ui/Icons'
import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import BrandMark from '@/components/ui/BrandMark'
import { getVenue } from '@/lib/venues'
import { isKnownClub, readClubCookie } from '@/lib/club-link'
import { safeNext } from '@/lib/return-to'

// The club someone is joining or returning to: from ?next=/book?club=<club> first, then the club-link cookie.
export function useArrivingClub(): string | null {
  const [name, setName] = useState<string | null>(null)
  useEffect(() => {
    let slug: string | null = null
    const next = safeNext(new URLSearchParams(window.location.search).get('next'))
    if (next) { try { slug = new URL(next, window.location.origin).searchParams.get('club') } catch { slug = null } }
    if (!isKnownClub(slug)) slug = readClubCookie()
    setName(isKnownClub(slug) ? getVenue(slug).name : null)
  }, [])
  return name
}

const REASONS: [ReactNode, string][] = [
  [<CalendarIcon key="c" size={18} />, 'Book any free court, any day this week'],
  [<SplitIcon key="s" size={18} />, 'Split the bill, each friend pays their share'],
  [<TrophyIcon key="t" size={18} />, 'Track every match and climb the ladder'],
]

export default function AuthShell({ title, subtitle, centered = false, back, club, children, footer, heading }: {
  title: string; subtitle?: string; centered?: boolean; back?: { href: string; label: string }
  club?: string | null; children: ReactNode; footer?: ReactNode
  heading?: ReactNode // a page's own big heading (log in's LET'S PLAY), in place of the mark + title
}) {
  return (
    <div className="min-h-screen md:grid md:grid-cols-2" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      {/* Computer only: the blue half. */}
      <aside className="hidden md:flex flex-col p-10 lg:p-12 text-white"
        style={{ background: 'radial-gradient(120% 90% at 100% 0%, rgba(127,176,255,.35), transparent 55%), linear-gradient(160deg, #2f6fd6, #1d3f8d)' }}>
        <Link href="/" aria-label="PadelTech home"><BrandMark size={18} onBlue /></Link>
        <div className="mt-auto">
          {club && <span className="inline-block rounded-full px-3 py-1 text-[11px] font-black uppercase" style={{ background: '#fff', color: '#0f151c', letterSpacing: '0.08em' }} data-testid="auth-club-pill">{club}</span>}
          <div className="text-[40px] lg:text-[46px] font-black leading-[1.05] mt-4" style={{ letterSpacing: '-0.02em' }}>Your next game<br />is 30 seconds away.</div>
          <div className="flex flex-col gap-3 mt-7">
            {REASONS.map(([i, t]) => (
              <div key={t} className="flex items-center gap-3 text-[15px]" style={{ color: '#e6efff' }}>
                <span className="flex items-center justify-center rounded-xl" style={{ width: 36, height: 36, background: 'rgba(255,255,255,.14)' }} aria-hidden>{i}</span>{t}
              </div>
            ))}
          </div>
        </div>
      </aside>

      <main className="flex justify-center px-4 py-6 md:items-center md:py-10"
        style={{ background: 'radial-gradient(120% 50% at 50% 0%, var(--brand-primary-muted), transparent 60%)' }}>
        <div className="w-full max-w-[400px]">
          {heading ? (
            <div className="md:hidden mt-2"><BrandMark size={17} /></div>
          ) : centered ? (
            <div className="text-center mt-6 mb-6 md:hidden"><BrandMark size={30} stacked /></div>
          ) : (
            <div className="md:hidden mt-2"><BrandMark size={15} /></div>
          )}
          {/* Always a way back: the page's own (Back to log in), else the front page. */}
          <Link href={(back ?? { href: '/' }).href} className="inline-flex items-center text-[13px] font-extrabold mt-4 md:mt-0" style={{ color: 'var(--brand-primary-text)', minHeight: 32 }} data-testid="auth-back">‹ {(back ?? { label: 'Back' }).label}</Link>
          {heading ?? (
            <div className={centered ? 'text-center md:text-left mb-5' : 'mt-3 mb-5'}>
              <h1 className={`${centered ? 'hidden md:block' : ''} text-[28px] md:text-[30px] font-black leading-tight`} style={{ border: 0, padding: 0, letterSpacing: '-0.02em' }}>{title}</h1>
              {subtitle && <p className="text-[14px] mt-1" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>}
            </div>
          )}
          {children}
          {footer && <div className="note-under text-center space-y-1">{footer}</div>}
        </div>
      </main>
    </div>
  )
}

// The rounded glass card the form sits in.
export function AuthCard({ children }: { children: ReactNode }) {
  return <div className="rounded-[20px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>{children}</div>
}

// "You're joining <club>" on sign up, when the player came from a club's QR code or link.
export function JoiningTicket({ club }: { club: string }) {
  const initials = club.split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]!.toUpperCase()).join('')
  return (
    <div className="flex items-center gap-3 rounded-[18px] px-3.5 py-3 mb-3.5" data-testid="joining-ticket"
      style={{ background: 'linear-gradient(160deg, rgba(47,111,214,.30), rgba(29,63,141,.18))', border: '1px solid var(--border)' }}>
      <span className="shrink-0 flex flex-col items-center justify-center text-white font-black" style={{ width: 40, height: 40, borderRadius: 12, background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }}>
        <span style={{ fontSize: 7, letterSpacing: '0.1em', color: '#cfe0ff' }}>CLUB</span><span className="leading-none text-[15px]">{initials}</span>
      </span>
      <span><span className="block text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.1em', color: 'var(--label-blue)' }}>You&apos;re joining</span><b className="text-[15px]">{club}</b></span>
    </div>
  )
}

// Show/hide password eye, shared by the password boxes.
export function EyeButton({ shown, onClick }: { shown: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="absolute right-1 top-1/2 -translate-y-1/2 transition-colors w-11 h-11 flex items-center justify-center"
      style={{ color: shown ? 'var(--brand-primary-text)' : 'var(--text-subtle)' }} aria-label={shown ? 'Hide password' : 'Show password'}>
      {shown ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" /><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
      )}
    </button>
  )
}

export const authLink = { color: 'var(--brand-primary-text)', fontWeight: 800 } as const
