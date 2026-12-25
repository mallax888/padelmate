'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { SWITCH_LABEL, switchHome, rememberViewMode, type SwitchMode } from '@/lib/view-mode'

// "Viewing as" card: one card says which side of the app you're in; tap it for a short list of the others, each with
// what it's for. On a computer the list opens above the card; on a phone it slides up from the bottom. Only people with
// more than one side see it (investors and managers, plus Admin for platform admins). Remembered in a cookie.
const MODE_TEXT: Record<SwitchMode, string> = {
  player: 'Book and play',
  manager: 'Run the club day to day',
  owner: 'Money and the big picture',
  admin: 'Clubs, fees and launch',
}
const ICON: Record<SwitchMode, JSX.Element> = {
  player: <><circle cx="12" cy="12" r="8.5" /><path d="M5.5 7.5c3 1.2 4.6 3.6 4.6 6.6M18.5 16.5c-3-1.2-4.6-3.6-4.6-6.6" /></>,
  manager: <><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1M8.5 11l2 2 4-4M8.5 17h7" /></>,
  owner: <><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  admin: <><path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6L12 3z" /><path d="M9 12l2 2 4-4" /></>,
}
const Icon = ({ m, size = 18 }: { m: SwitchMode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICON[m]}</svg>
)

export default function ViewSwitch({ mode, modes = ['player', 'manager'], onNavigate }: {
  mode: SwitchMode
  modes?: SwitchMode[]
  onNavigate?: () => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState<null | 'pop' | 'sheet'>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    const onDown = (e: MouseEvent) => { if (open === 'pop' && box.current && !box.current.contains(e.target as Node)) setOpen(null) }
    window.addEventListener('keydown', onKey); document.addEventListener('mousedown', onDown)
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [open])

  const choose = (next: SwitchMode) => {
    setOpen(null)
    if (next === mode) return
    onNavigate?.()
    rememberViewMode(next)
    router.push(switchHome(next))
    router.refresh()
  }
  const toggle = () => setOpen(o => (o ? null : window.matchMedia('(min-width: 768px)').matches ? 'pop' : 'sheet'))

  const list = (
    <div role="menu" aria-label="View the app as" className="flex flex-col gap-0.5">
      {modes.map(m => {
        const on = m === mode
        return (
          <button key={m} type="button" role="menuitemradio" aria-checked={on} onClick={() => choose(m)} data-testid={`view-${m}`}
            className="flex items-center gap-3 w-full text-left rounded-[13px] px-2.5 py-2.5"
            style={{ background: on ? 'rgba(212,245,60,.14)' : 'transparent', boxShadow: on ? 'inset 0 0 0 1px rgba(212,245,60,.35)' : 'none' }}>
            <span className="inline-flex items-center justify-center rounded-[10px] shrink-0"
              style={{ width: 32, height: 32, background: on ? 'var(--lime)' : 'var(--bg-raised)', color: on ? '#0b1220' : 'var(--text-primary)' }}><Icon m={m} size={17} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{SWITCH_LABEL[m]}</span>
              <span className="block text-[12px] mt-px" style={{ color: 'var(--text-muted)' }}>{MODE_TEXT[m]}</span>
            </span>
            {on && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--lime-text, #65a30d)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 view-tick"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
          </button>
        )
      })}
    </div>
  )

  return (
    <div ref={box} className="relative" data-testid="view-switch">
      {open === 'pop' && (
        <div className="absolute left-0 right-0 bottom-full mb-2 z-[60] rounded-[18px] p-1.5"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 18px 40px rgba(0,0,0,.28)' }}>{list}</div>
      )}
      <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={!!open} data-testid="view-card"
        className="flex items-center gap-3 w-full text-left rounded-[16px] px-3 py-2.5"
        style={{ background: 'linear-gradient(135deg,#1e3a8a,#2563eb)', color: '#fff', boxShadow: '0 8px 22px -8px rgba(37,99,235,.7)' }}>
        <span className="inline-flex items-center justify-center rounded-[11px] shrink-0" style={{ width: 34, height: 34, background: 'rgba(255,255,255,.16)' }}><Icon m={mode} size={18} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'rgba(255,255,255,.72)' }}>Viewing as</span>
          <span className="block text-[15px] font-black leading-tight" data-testid="view-current">{SWITCH_LABEL[mode]}</span>
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--lime)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden
          style={{ transform: open ? 'none' : 'rotate(180deg)', transition: 'transform .2s' }}><path d="M6 15l6-6 6 6" /></svg>
      </button>
      {open === 'sheet' && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center" role="dialog" aria-modal="true" aria-label="View the app as">
          <div className="absolute inset-0" style={{ background: 'rgba(10,12,15,0.55)' }} onClick={() => setOpen(null)} />
          <div className="relative w-full max-w-md rounded-t-[26px] px-3 pt-3"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', paddingBottom: 'calc(18px + env(safe-area-inset-bottom))' }}>
            <div className="mx-auto mb-3" style={{ width: 42, height: 4, borderRadius: 4, background: 'var(--text-subtle)', opacity: 0.6 }} />
            <div className="px-2.5 pb-2 text-[17px] font-extrabold" style={{ color: 'var(--text-primary)' }}>View the app as</div>
            {list}
          </div>
        </div>
      )}
    </div>
  )
}
