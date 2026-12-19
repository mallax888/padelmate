'use client'
// The cover page's three panels (Player lime, Manager blue, Owner white), each with one live line. Tapping one opens
// that side of the app and remembers it; "Always open where I left off" skips this page next time.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Logo } from '@/components/ui/BrandMark'
import { homePathFor, rememberViewMode, type ViewMode } from '@/lib/view-mode'
import { setCoverSkip } from '@/lib/cover'

const LOOK: Record<ViewMode, { title: string; blurb: string; bg: string; fg: string; sub: string; chip: string; go: { bg: string; fg: string }; border?: string; art: React.ReactNode }> = {
  player: {
    title: 'Player', blurb: 'Book a court, find a game, split the bill', bg: 'var(--lime)', fg: '#14181d', sub: 'rgba(20,24,29,.72)', chip: 'rgba(0,0,0,.1)', go: { bg: '#14181d', fg: 'var(--lime)' },
    art: <><circle cx="12" cy="12" r="10" /><path d="M2 12c5 0 10-5 10-10M22 12c-5 0-10 5-10 10" /></>,
  },
  manager: {
    title: 'Manager', blurb: "Today's games, check-ins and the desk", bg: '#2f6fd6', fg: '#ffffff', sub: 'rgba(255,255,255,.82)', chip: 'rgba(0,0,0,.2)', go: { bg: '#ffffff', fg: '#2f6fd6' },
    art: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18" /></>,
  },
  owner: {
    title: 'Investor', blurb: 'Money, ideas, team and settings', bg: '#ffffff', fg: '#14181d', sub: 'rgba(20,24,29,.66)', chip: '#eef1f6', go: { bg: '#14181d', fg: '#ffffff' }, border: '1px solid var(--border)',
    art: <path d="M4 20V10M10 20V4M16 20v-7" />,
  },
}

export default function CoverPicker({ modes, lines, name, skip }: { modes: ViewMode[]; lines: Partial<Record<ViewMode, string>>; name: string | null; skip: boolean }) {
  const router = useRouter()
  const [remember, setRemember] = useState(skip)
  const [going, setGoing] = useState<ViewMode | null>(null)
  const order: ViewMode[] = (['player', 'manager', 'owner'] as ViewMode[]).filter(m => modes.includes(m))
  const go = (m: ViewMode) => { setGoing(m); rememberViewMode(m); router.push(homePathFor(m)); router.refresh() }
  return (
    <main className="min-h-[100dvh] pb-6 [@media(max-height:760px)]:pb-4 sm:pb-10" style={{ background: 'var(--bg-base)' }} data-testid="cover">
      {/* A solid top bar that stays put, like the app's own: newer iPhones then colour the clock area to match
          instead of blurring whatever sits under it (which smudged the logo). */}
      <div className="sticky top-0 z-20" style={{ background: 'var(--bg-base)' }} data-testid="cover-top">
        <div className="max-w-[460px] mx-auto px-4 h-14 sm:h-16 flex items-center justify-between">
          <Logo height={30} />
          {name && <span className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Hi {name}</span>}
        </div>
      </div>
      <div className="max-w-[460px] mx-auto px-4">
        <h1 className="text-[22px] font-black mt-2 mb-1" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>Where to today?</h1>
        <div className="flex flex-col gap-3 [@media(max-height:760px)]:gap-2.5 mt-4 [@media(max-height:760px)]:mt-3">
          {order.map(m => {
            const l = LOOK[m]
            return (
              <button key={m} type="button" onClick={() => go(m)} disabled={!!going} data-testid={`cover-${m}`}
                className="relative overflow-hidden text-left rounded-[24px] p-5 [@media(max-height:760px)]:py-4 transition-transform active:scale-[.985] disabled:opacity-80"
                style={{ background: l.bg, color: l.fg, border: l.border, minHeight: 168, boxShadow: m === 'owner' ? '0 10px 30px rgba(0,0,0,.18)' : undefined }}>
                <svg viewBox="0 0 24 24" width="124" height="124" aria-hidden className="absolute -right-4 -top-4" style={{ fill: 'none', stroke: l.fg, strokeWidth: 2, opacity: 0.14 }}>{l.art}</svg>
                <span className="block text-[24px] font-black" style={{ letterSpacing: '-0.02em' }}>{l.title}</span>
                <span className="block text-[13.5px] mt-0.5 pr-12" style={{ color: l.sub }}>{l.blurb}</span>
                <span className="flex items-end justify-between gap-3 mt-9 [@media(max-height:760px)]:mt-3">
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
        <p className="text-center text-[12px] mt-2" style={{ color: 'var(--text-muted)' }}>You can switch any time from your picture at the top.</p>
      </div>
    </main>
  )
}
