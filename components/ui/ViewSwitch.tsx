'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { MODE_LABEL, homePathFor, rememberViewMode, type ViewMode } from '@/lib/view-mode'

const display = { fontFamily: 'var(--font-display), Manrope, sans-serif' } as const

// "View the app as Player · Manager · Owner". Only ever rendered for club accounts, who are the only
// people with more than one side: owners get all three, managers Player and Manager. The choice is
// remembered (cookie) so the next visit opens on the same side.
const MODE_TEXT: Record<ViewMode, string> = {
  player: 'Book a court, open play, my games',
  manager: 'Run the day: Today, board, bookings, players',
  owner: 'Is the club making money? Reports, prices, team',
}

export default function ViewSwitch({ mode, modes = ['player', 'manager'], variant = 'pill', onNavigate }: {
  mode: ViewMode
  modes?: ViewMode[]
  variant?: 'pill' | 'row' | 'segment'
  onNavigate?: () => void
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const choose = (next: ViewMode) => {
    setOpen(false)
    onNavigate?.()
    if (next === mode) return
    rememberViewMode(next)
    router.push(homePathFor(next))
    router.refresh()
  }

  const label = MODE_LABEL[mode]
  const others = modes.filter(m => m !== mode).map(m => MODE_LABEL[m]).join(' or ')

  return (
    <>
      {variant === 'segment' ? (
        <div className="flex p-[3px] rounded-full" style={{ background: 'var(--bg-raised)' }} role="group" aria-label="View the app as">
          <span className="sr-only">View as {label}. Tap to switch to {others}.</span>
          {modes.map(m => (
            <button key={m} type="button" onClick={() => choose(m)} aria-pressed={mode === m} data-testid={`view-${m}`} className="flex-1 rounded-full py-1.5 text-[12.5px] font-extrabold"
              style={mode === m ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } : { color: 'var(--text-primary)', opacity: 0.85 }}>{MODE_LABEL[m]}</button>
          ))}
        </div>
      ) : variant === 'pill' ? (
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
          className="inline-flex items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-extrabold shrink-0"
          style={{ minHeight: 40, background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)', color: 'var(--brand-primary-text)' }}>
          <span aria-hidden>⇄</span> {label}
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
          className="flex items-center justify-between w-full px-3 py-3 rounded-lg text-base"
          style={{ color: 'var(--text-primary)', background: 'var(--bg-raised)' }}>
          <span className="min-w-0 text-left">
            <span className="block">View as <b style={{ color: 'var(--brand-primary-text)' }}>{label}</b></span>
            <span className="block text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Tap to switch to {others}</span>
          </span>
          <span aria-hidden style={{ color: 'var(--text-subtle)' }}>⇄</span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center" role="dialog" aria-modal="true" aria-label="View the app as">
          <div className="absolute inset-0" style={{ background: 'rgba(10,12,15,0.55)' }} onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-md rounded-t-[26px] md:rounded-[26px] px-4 pt-3.5"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom))' }}>
            <div className="mx-auto mb-3.5 md:hidden" style={{ width: 42, height: 4, borderRadius: 4, background: 'var(--text-subtle)', opacity: 0.6 }} />
            <div className="text-[19px] font-extrabold" style={{ ...display, color: 'var(--text-primary)' }}>View the app as</div>
            {[...modes].reverse().map(id => ({ id, letter: MODE_LABEL[id][0], title: MODE_LABEL[id], text: MODE_TEXT[id] })).map(o => {
              const selected = o.id === mode
              return (
                <button key={o.id} type="button" onClick={() => choose(o.id)} aria-pressed={selected}
                  className="flex items-center gap-3.5 w-full text-left rounded-2xl p-3.5 mt-3"
                  style={{
                    minHeight: 68,
                    background: selected ? 'var(--brand-primary-muted)' : 'var(--bg-raised)',
                    border: `1px solid ${selected ? 'var(--brand-primary)' : 'var(--border)'}`,
                  }}>
                  <span className="inline-flex items-center justify-center rounded-[11px] font-extrabold shrink-0"
                    style={{ width: 34, height: 34, background: selected ? 'var(--brand-primary)' : 'var(--bg-surface)', color: selected ? 'var(--brand-primary-on)' : 'var(--text-primary)', border: selected ? 'none' : '1px solid var(--border)' }}>{o.letter}</span>
                  <span className="min-w-0">
                    <span className="block text-[14.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{o.title}</span>
                    <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{o.text}</span>
                  </span>
                  <span aria-hidden className="ml-auto shrink-0 rounded-full"
                    style={{ width: 22, height: 22, border: `2px solid ${selected ? 'var(--brand-primary)' : 'var(--text-subtle)'}`, background: selected ? 'radial-gradient(circle, var(--brand-primary) 0 45%, transparent 50%)' : 'transparent' }} />
                </button>
              )
            })}
            <p className="text-center text-[11.5px] mt-3.5" style={{ color: 'var(--text-subtle)' }}>Only club investors and managers see this switch.</p>
          </div>
        </div>
      )}
    </>
  )
}
