'use client'
// The cover page's three panels (Player lime, Manager blue, Owner white), each with one live line. Tapping one opens
// that side of the app and remembers it; "Always open where I left off" skips this page next time. Back returns to the
// side you were on, and your picture opens your account, light or dark, and Sign out. Side by side on a computer.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/ui/AuthProvider'
import Avatar from '@/components/ui/Avatar'
import { getInitials } from '@/lib/utils'
import { useTheme } from 'next-themes'
import { SHOW_TIP } from '@/lib/browser-darkens'
import { Logo } from '@/components/ui/BrandMark'
import { homePathFor, rememberViewMode, type ViewMode } from '@/lib/view-mode'
import { setCoverSkip } from '@/lib/cover'

const LOOK: Record<ViewMode, { title: string; blurb: string; bg: string; fg: string; sub: string; chip: string; go: { bg: string; fg: string }; border?: string; art: React.ReactNode }> = {
  player: {
    title: 'Player', blurb: 'Book a court, find a game, split the bill', bg: 'var(--lime)', fg: '#14181d', sub: 'rgba(20,24,29,.72)', chip: 'rgba(0,0,0,.1)', go: { bg: '#14181d', fg: 'var(--lime)' },
    art: <><circle cx="12" cy="12" r="10" /><path d="M2 12c5 0 10-5 10-10M22 12c-5 0-10 5-10 10" /></>,
  },
  manager: {
    title: 'Manager', blurb: "Today's games, check-ins and the desk", bg: 'linear-gradient(160deg,#2f6fd6,#1d3f8d)', fg: '#ffffff', sub: 'rgba(255,255,255,.86)', chip: 'rgba(255,255,255,.18)', go: { bg: '#ffffff', fg: '#1d3f8d' },
    art: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18" /></>,
  },
  owner: {
    title: 'Investor', blurb: 'Money, ideas, team and settings', bg: 'linear-gradient(180deg,#ffffff,#dfe4ec)', fg: '#14181d', sub: 'rgba(20,24,29,.72)', chip: 'rgba(20,24,29,.09)', go: { bg: '#14181d', fg: '#ffffff' }, border: '1px solid var(--border)',
    art: <path d="M4 20V10M10 20V4M16 20v-7" />,
  },
}

export default function CoverPicker({ modes, lines, me, back, last, skip }: {
  modes: ViewMode[]; lines: Partial<Record<ViewMode, string>>; me: { id: string; name: string | null }
  /** Where Back goes: the side they were on. */ back: string; /** The side they picked last, for its tag. */ last: ViewMode | null; skip: boolean
}) {
  const router = useRouter()
  // Phones: one column. A computer: the panels sit side by side, across the same width as the rest of the app.
  const [remember, setRemember] = useState(skip)
  const [going, setGoing] = useState<ViewMode | null>(null)
  const order: ViewMode[] = (['player', 'manager', 'owner'] as ViewMode[]).filter(m => modes.includes(m))
  const wide = `max-w-[460px] ${order.length === 3 ? 'md:max-w-[1100px]' : 'md:max-w-[760px]'}`
  const go = (m: ViewMode) => { setGoing(m); rememberViewMode(m); router.push(homePathFor(m)); router.refresh() }
  return (
    <main className="min-h-[100dvh] pb-6 [@media(max-height:760px)]:pb-4 sm:pb-10" style={{ background: 'var(--bg-base)' }} data-testid="cover">
      {/* A solid top bar that stays put, like the app's own: newer iPhones then colour the clock area to match
          instead of blurring whatever sits under it (which smudged the logo). */}
      <div className="sticky top-0 z-20" style={{ background: 'var(--bg-base)', borderBottom: '1px solid var(--border)' }} data-testid="cover-top">
        <div className={`${wide} mx-auto px-4 h-14 sm:h-16 flex items-center gap-3`}>
          <Link href={back} aria-label="Back" data-testid="cover-back" className="inline-flex items-center justify-center rounded-full shrink-0 -ml-1"
            style={{ width: 40, height: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
          </Link>
          <Logo height={30} />
          <CoverMenu id={me.id} name={me.name} />
        </div>
      </div>
      <div className={`${wide} mx-auto px-4 md:pt-4`}>
        <h1 className="text-[22px] font-black mt-2 mb-1" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>Where to today?</h1>
        <div className={`grid gap-3 [@media(max-height:760px)]:gap-2.5 mt-4 [@media(max-height:760px)]:mt-3 md:gap-4 ${order.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
          {order.map(m => {
            const l = LOOK[m]
            return (
              <button key={m} type="button" onClick={() => go(m)} disabled={!!going} data-testid={`cover-${m}`}
                className="relative overflow-hidden text-left rounded-[24px] p-5 [@media(max-height:760px)]:py-4 flex flex-col min-h-[168px] [@media(max-height:760px)]:min-h-[150px] md:!min-h-[250px] transition-transform active:scale-[.985] disabled:opacity-80"
                style={{ background: l.bg, color: l.fg, border: l.border }}>
                <svg viewBox="0 0 24 24" width="124" height="124" aria-hidden className="absolute -right-4 -top-4" style={{ fill: 'none', stroke: l.fg, strokeWidth: 2, opacity: 0.14 }}>{l.art}</svg>
                <span className="flex items-center gap-2.5 text-[24px] font-black" style={{ letterSpacing: '-0.02em' }}>{l.title}
                  {last === m && <span className="text-[11px] font-extrabold rounded-full px-2.5 py-1" style={{ letterSpacing: 0, background: '#14181d', color: '#ffffff' }} data-testid="cover-last">Last time</span>}</span>
                <span className="block text-[13.5px] mt-0.5 pr-12" style={{ color: l.sub }}>{l.blurb}</span>
                <span className="flex items-end justify-between gap-3 mt-auto pt-3">
                  {lines[m] ? <span className="text-[12.5px] font-extrabold rounded-full px-3 py-1.5" style={{ background: l.chip }} data-testid={`cover-${m}-line`}>{lines[m]}</span> : <span />}
                  <span className="w-11 h-11 rounded-full flex items-center justify-center shrink-0" style={{ background: l.go.bg, color: l.go.fg }} aria-hidden>
                    {going === m ? '…' : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        <label className="flex items-center justify-center gap-2.5 mt-6 [@media(max-height:760px)]:mt-4 text-[13.5px] cursor-pointer select-none" style={{ color: 'var(--text-muted)' }}>
          <input type="checkbox" className="sr-only peer" checked={remember} data-testid="cover-remember"
            onChange={e => { setRemember(e.target.checked); setCoverSkip(e.target.checked) }} />
          <span aria-hidden className="relative w-10 h-6 rounded-full transition-colors" style={{ background: remember ? 'var(--lime)' : 'var(--bg-raised)', border: '1px solid var(--border)' }}>
            <span className="absolute top-[3px] w-4 h-4 rounded-full transition-all" style={{ left: remember ? 20 : 3, background: remember ? '#14181d' : 'var(--text-muted)' }} />
          </span>
          Always open where I left off
        </label>
      </div>
    </main>
  )
}

// Your picture: who is signed in, your profile, light or dark, and Sign out.
function CoverMenu({ id, name }: { id: string; name: string | null }) {
  const router = useRouter(), { profile, signOut } = useAuth(), { resolvedTheme, forcedTheme, setTheme } = useTheme(), photo = (profile as any)?.avatar_url as string | undefined
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])
  const row = 'flex items-center w-full px-3 text-left text-[14px] font-bold', line = { minHeight: 46, borderTop: '1px solid var(--border)', color: 'var(--text-primary)' } as const
  const out = async () => { setOpen(false); await signOut(); router.push('/auth/login') }
  return (
    <span className="relative ml-auto">
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Your account" data-testid="cover-me"
        className="inline-flex items-center justify-center rounded-full overflow-hidden text-[13px] font-extrabold text-white" style={{ width: 40, height: 40, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>
        {photo ? <Avatar name={name ?? ''} photoUrl={photo} size={40} testId="cover-photo" /> : getInitials(name ?? '')}</button>
      {open && <>
        <span className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
        <div role="menu" data-testid="cover-menu" className="absolute right-0 top-12 z-50 w-[220px] rounded-[16px] p-1.5" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)', boxShadow: '0 18px 40px rgba(0,0,0,0.45)' }}>
          <div className="px-3 pt-2 pb-2.5"><div className="text-[14px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{name ?? 'You'}</div><div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>Signed in</div></div>
          <Link role="menuitem" href={`/players/${id}`} className={row} style={line} data-testid="cover-profile">My account</Link>
          <button type="button" role="menuitem" onClick={() => forcedTheme ? window.dispatchEvent(new Event(SHOW_TIP)) : setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} className={row} style={line} data-testid="cover-theme">Light or dark</button>
          <button type="button" role="menuitem" onClick={out} className={row} style={{ ...line, color: 'var(--brand-crimson)' }} data-testid="cover-signout">Sign out</button>
        </div>
      </>}
    </span>
  )
}
