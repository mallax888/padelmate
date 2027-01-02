'use client'
// One frame for every pop-up: a title in the pages' own lettering, the choices, then Cancel (grey, left) and the
// action (lime, right) saying exactly what it will do. Centred on a computer; slides up from the bottom on a phone.
import PullBar from '@/components/ui/PullBar'
import { whyNot } from '@/lib/why'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } as const
const PILL = { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

export function SheetLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mt-3.5 mb-1.5" style={{ color: 'var(--text-primary)' }}>
      <h3 className="inline text-[15.5px] font-bold">{children}</h3>{hint && <span className="text-[12.5px] font-medium ml-1.5" style={{ color: 'var(--text-muted)' }}>{hint}</span>}
    </div>
  )
}

export function SheetClose({ onClose, testId, disabled }: { onClose: () => void; testId?: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClose} disabled={disabled} aria-label="Close" data-testid={testId} className="shrink-0 inline-flex items-center justify-center rounded-full" style={{ width: 34, height: 34, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
      <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  )
}
// The title, a quiet line under it, and Close: the top of every pop-up, the ones with a frame of their own included.
export function SheetHead({ title, sub, onClose, closeTestId, busy }: { /** Leave out when the content says it in its own big words. */ title?: string; sub?: ReactNode; onClose: () => void; closeTestId?: string; busy?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 pt-0.5">
        {title && <h2 className={`page-title ${/[?!.…]$/.test(title.trim()) ? 'is-question' : ''}`} style={{ fontSize: 24, lineHeight: 1.15 }}>{title}</h2>}
        {sub && <div className="text-[13.5px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>{sub}</div>}
      </div>
      <SheetClose onClose={onClose} testId={closeTestId} disabled={busy} />
    </div>
  )
}

// A pill choice: white when picked, or lime on the pages with the big blue header (`lime`).
export const LIME_PICKED = { background: 'rgba(212,245,60,.16)', color: 'var(--text-primary)', border: '1.5px solid var(--lime-text)' } as const
export function Choice({ on, onClick, children, testId, lime = false, cell = false }: { on: boolean; onClick: () => void; children: ReactNode; testId?: string; lime?: boolean; /** Fills its place in a grid (a list of times). */ cell?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} data-testid={testId}
      className={`rounded-full font-extrabold whitespace-nowrap ${cell ? 'w-full px-1 min-h-[38px] text-[13px]' : 'px-4 min-h-[40px] text-[13.5px]'}`} style={on ? (lime ? LIME_PICKED : PICKED) : PILL}>{children}</button>
  )
}

export default function Sheet({ title, sub, showTitle = true, onClose, children, action, onAction, busy = false, disabled = false, why, cancelText = 'Cancel', onCancel, stack = false, phoneOnly = false, testId }: {
  title: string; /** A quiet line under the title. */ sub?: ReactNode; /** false when the content says it in its own big words. */ showTitle?: boolean; onClose: () => void; children: ReactNode
  /** Leave out for a pop-up that only shows something: it gets one button. */ action?: string; onAction?: () => void; /** When the grey button does more than close. */ onCancel?: () => void; /** Two full-width buttons, for long words. */ stack?: boolean; /** Not on a computer, where the same thing shows in the page. */ phoneOnly?: boolean; busy?: boolean; disabled?: boolean; /** What's missing: a tap on the greyed-out button says it. */ why?: string | false | null; cancelText?: string; testId?: string
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  if (typeof document === 'undefined') return null
  // Drawn on top of the whole page, not inside the card that opened it: a card can trap a pop-up under the bottom bar.
  return createPortal((
    <div className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 ${phoneOnly ? 'md:hidden' : ''}`} style={{ background: 'rgba(5,10,18,0.6)' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} data-testid={testId}
        className="sheet-panel w-full sm:max-w-[460px] max-h-[92vh] overflow-y-auto rounded-t-[22px] sm:rounded-[22px] px-5 pt-2.5 sm:pt-5"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 30px 60px rgba(0,0,0,.45)' }}>
        <PullBar className="sm:hidden mb-3" hold={busy} onClose={onClose} />
        <SheetHead title={showTitle ? title : undefined} sub={sub} onClose={onClose} />
        {children}
        {/* Pinned to the very bottom of the pop-up, so the buttons are always in reach however long it is, and nothing shows under them. */}
        <div className={`grid ${action && !stack ? 'grid-cols-[1fr_2fr] gap-2.5' : 'grid-cols-1 gap-2'} mt-2 sticky bottom-0 -mx-5 px-5 pt-2.5`} style={{ background: 'var(--bg-surface)', paddingBottom: 'calc(18px + env(safe-area-inset-bottom))' }}>
          {!stack && <button type="button" onClick={onCancel ?? onClose} className="btn-main" style={{ minHeight: 48, borderRadius: 14, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }} data-testid="sheet-cancel">{cancelText}</button>}
          {action && <button type="button" {...whyNot(!busy && (why || (disabled && 'Fill in the details above first')), onAction ?? onClose)} disabled={busy} className="btn-main btn-main-lime disabled:opacity-50" style={{ minHeight: 48, borderRadius: 14 }} data-testid="sheet-action">{busy ? 'Saving…' : action}</button>}
          {stack && <button type="button" onClick={onCancel ?? onClose} className="btn-main" style={{ minHeight: 48, borderRadius: 14, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }} data-testid="sheet-cancel">{cancelText}</button>}
        </div>
      </div>
    </div>
  ), document.body)
}
