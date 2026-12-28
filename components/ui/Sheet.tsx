'use client'
// One frame for every pop-up: a small blue label, a plain question, the choices, then Cancel (grey, left) and the
// action (lime, right) saying exactly what it will do. Centred on a computer; slides up from the bottom on a phone.
import { whyNot } from '@/lib/why'
import { useEffect, type ReactNode } from 'react'

const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } as const
const PILL = { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const

export function SheetLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="text-[11.5px] font-black uppercase mt-5 mb-2" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>
      {children}{hint && <span className="normal-case font-semibold ml-1.5" style={{ letterSpacing: 0 }}>{hint}</span>}
    </div>
  )
}

// A pill choice: white when picked, or lime on the pages with the big blue header (`lime`).
export const LIME_PICKED = { background: 'color-mix(in srgb, #d4f53c 16%, transparent)', color: 'var(--text-primary)', border: '1.5px solid var(--lime-text)' } as const
export function Choice({ on, onClick, children, testId, lime = false }: { on: boolean; onClick: () => void; children: ReactNode; testId?: string; lime?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} data-testid={testId}
      className="rounded-full px-4 min-h-[40px] text-[13.5px] font-extrabold whitespace-nowrap" style={on ? (lime ? LIME_PICKED : PICKED) : PILL}>{children}</button>
  )
}

export default function Sheet({ label, title, onClose, children, action, onAction, busy = false, disabled = false, why, cancelText = 'Cancel', testId }: {
  label: string; title: string; onClose: () => void; children: ReactNode
  action: string; onAction: () => void; busy?: boolean; disabled?: boolean; /** What's missing: a tap on the greyed-out button says it. */ why?: string | false | null; cancelText?: string; testId?: string
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(5,10,18,0.6)' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} data-testid={testId}
        className="sheet-panel w-full sm:max-w-[560px] max-h-[92vh] overflow-y-auto rounded-t-[22px] sm:rounded-[22px] p-5 sm:p-6"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: '0 30px 60px rgba(0,0,0,.45)', paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>{label}</div>
            <div className="text-[20px] font-black mt-1" style={{ color: 'var(--text-primary)' }}>{title}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 inline-flex items-center justify-center rounded-[11px] text-[15px] font-black"
            style={{ width: 34, height: 34, background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>✕</button>
        </div>
        {children}
        {/* Pinned to the bottom of the pop-up, so the buttons are always in reach on a phone however long it is. */}
        <div className="grid grid-cols-[1fr_2fr] gap-3 mt-6 sticky -bottom-5 sm:-bottom-6 -mx-5 sm:-mx-6 px-5 sm:px-6 pt-3 pb-1" style={{ background: 'var(--bg-surface)' }}>
          <button type="button" onClick={onClose} className="btn-main" style={{ borderRadius: 16, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }} data-testid="sheet-cancel">{cancelText}</button>
          <button type="button" {...whyNot(!busy && (why || (disabled && 'Fill in the details above first')), onAction)} disabled={busy} className="btn-main btn-main-lime disabled:opacity-50" style={{ borderRadius: 16 }} data-testid="sheet-action">{busy ? 'Saving…' : action}</button>
        </div>
      </div>
    </div>
  )
}
