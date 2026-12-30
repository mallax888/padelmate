'use client'
// Every payment in the app looks the same: the blue pay button. PAY, the amount large, and an arrow. Nothing else
// goes on it (no dates or extra words): what you are paying for is written above it. A second choice next to it (Pay all weeks) is a plain grey bar under it.
import type { CSSProperties } from 'react'

// The label for money still to pay, everywhere: amber. Paid is the green money bubble.
export const DUE_CHIP: CSSProperties = { background: 'var(--due-chip-bg)', color: 'var(--due-chip-fg)', border: '1px solid var(--due-chip-edge)' }

export default function PayButton({ label = 'Pay', amount, suffix, onClick, busy = false, busyText = 'Opening payment…', disabled = false, variant = 'pay', testId, ariaLabel, className = '' }: {
  label?: string; amount?: string | null; suffix?: string; onClick: () => void; busy?: boolean; busyText?: string; disabled?: boolean
  variant?: 'pay' | 'other'; testId?: string; ariaLabel?: string; className?: string
}) {
  if (variant === 'other') {
    return (
      <button type="button" data-pay-button="" onClick={onClick} disabled={busy || disabled} data-testid={testId} aria-label={ariaLabel}
        className={`w-full rounded-[16px] px-4 text-[14px] font-bold disabled:opacity-50 ${className}`}
        style={{ minHeight: 48, background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>
        {busy ? busyText : `${label}${amount ? ` · ${amount}` : ''}`}
      </button>
    )
  }
  return (
    <button type="button" data-pay-button="" onClick={onClick} disabled={busy || disabled} data-testid={testId} aria-label={ariaLabel ?? (amount ? `${label} ${amount}` : label)}
      className={`w-full rounded-[16px] px-3.5 py-2.5 flex flex-nowrap items-center justify-center gap-x-2.5 transition-all disabled:opacity-60 ${className}`}
      style={{ minHeight: 60, background: 'var(--brand-primary)', color: 'var(--brand-primary-on)', boxShadow: 'var(--glow-primary)' }}>
      {busy ? <span className="text-lg font-extrabold">{busyText}</span> : amount ? (
        <>
          {/* The amount is what someone is deciding on, so it leads; the label steps back. */}
          <span className="leading-none font-extrabold uppercase whitespace-nowrap" style={{ fontSize: suffix ? 16 : 18, letterSpacing: '0.1em', opacity: 0.95 }}>{label}</span>
          {/* A little smaller with "/month" after it, so PAY, the amount and the arrow always fit on one line. */}
          <span className="leading-none whitespace-nowrap price-figure" style={{ fontSize: suffix ? 27 : 32 }}>
            {amount}{suffix && <span className="text-[14px] font-bold" style={{ letterSpacing: 0, opacity: 0.8 }}>{suffix}</span>}
          </span>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d="M4 12h15M13 6l6 6-6 6"/></svg>
        </>
      ) : <span className="text-[17px] font-extrabold">{label}</span>}
    </button>
  )
}
