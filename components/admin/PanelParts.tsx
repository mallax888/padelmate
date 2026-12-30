'use client'
// The pieces every Club settings panel is built from, so they all look alike: rows that switch something on, rows to pick
// one of, a line of quick choices, facts with a tick, and the two buttons. Headings and boxes come from PageParts.
import type { ReactNode } from 'react'
import Toggle from '@/components/ui/Toggle'

const main = { color: 'var(--text-primary)' } as const, quiet = { color: 'var(--text-muted)' } as const
export const Chevron = () => <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>

// Everything in a panel. The first heading sits at the top without a gap.
export const Panel = ({ children, testId, id }: { children: ReactNode; testId?: string; id?: string }) => <div id={id} className="scroll-mt-24 [&>section:first-child]:mt-0" data-testid={testId}>{children}</div>

export const Words = ({ title, sub }: { title: ReactNode; sub?: ReactNode }) => (
  <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold" style={main}>{title}</span>{sub && <span className="block text-[12.5px] mt-0.5 leading-snug" style={quiet}>{sub}</span>}</span>
)
const ROW = 'w-full flex items-center gap-3 px-4 py-2 text-left', TALL = { minHeight: 56 } as const

export function SwitchRow({ title, sub, on, onClick, disabled, label, testId }: { title: string; sub?: ReactNode; on: boolean; onClick: () => void; disabled?: boolean; label?: string; testId?: string }) {
  return <div className={ROW} style={TALL}><Words title={title} sub={sub} /><Toggle on={on} label={label ?? title} onClick={onClick} disabled={disabled} testId={testId} /></div>
}
export function PickRow({ title, sub, on, onClick, disabled, testId }: { title: string; sub?: ReactNode; on: boolean; onClick: () => void; disabled?: boolean; testId?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={onClick} className={ROW} style={TALL} data-testid={testId}>
      <Words title={title} sub={sub} />
      <span aria-hidden className="shrink-0 rounded-full" style={{ width: 22, height: 22, border: on ? '7px solid var(--lime)' : '2px solid var(--text-subtle)' }} />
    </button>
  )
}
export const Tick = ({ children, testId }: { children: ReactNode; testId?: string }) => (
  <div className="flex items-center gap-3 px-4 py-2.5 text-[13.5px] leading-snug" style={{ minHeight: 44, color: 'var(--text-primary)' }} data-testid={testId}>
    <span aria-hidden className="shrink-0 font-black" style={{ color: 'var(--success, #35c27a)' }}>✓</span><span className="min-w-0">{children}</span>
  </div>
)
// A row that opens something: a button, or a link to a page in a new tab.
export function OpenRow({ title, sub, value, onClick, href, testId, lead, dim = false }: { title: ReactNode; sub?: ReactNode; value?: ReactNode; onClick?: () => void; href?: string; testId?: string; lead?: ReactNode; dim?: boolean }) {
  const body = <>{lead}<Words title={title} sub={sub} />{value != null && <span className="price-figure text-[15px] whitespace-nowrap" style={main}>{value}</span>}<Chevron /></>, style = { ...TALL, opacity: dim ? 0.6 : 1 }
  return href ? <a href={href} target="_blank" rel="noreferrer" className={ROW} style={style} data-testid={testId}>{body}</a> : <button type="button" onClick={onClick} className={ROW} style={style} data-testid={testId}>{body}</button>
}
// Quick choices side by side; the picked one is white.
export function Choices<T extends string | number | null>({ items, value, onPick, label, disabled, cols, testId }: { items: { v: T; text: string; say?: string; off?: boolean }[]; value: T; onPick: (v: T) => void; label: string; disabled?: boolean; cols?: number; testId?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols ?? items.length}, minmax(0, 1fr))` }} data-testid={testId}>
      {items.map(i => { const on = i.v === value; return (
        <button key={String(i.v)} type="button" role="radio" aria-checked={on} aria-label={i.say} disabled={disabled || i.off} onClick={() => { if (!on) onPick(i.v) }} data-testid={testId ? `${testId}-${i.v ?? 'none'}` : undefined}
          className="rounded-[13px] px-1 text-[14px] font-extrabold whitespace-nowrap disabled:opacity-50" style={{ minHeight: 46, ...(on ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } : { background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' }) }}>{i.text}</button>) })}
    </div>
  )
}
export const LimeButton = ({ children, onClick, disabled, testId }: { children: ReactNode; onClick: () => void; disabled?: boolean; testId?: string }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="btn-main btn-main-lime w-full disabled:opacity-60" style={{ borderRadius: 16 }} data-testid={testId}>{children}</button>
)
export const GreyButton = ({ children, onClick, disabled, testId }: { children: ReactNode; onClick: () => void; disabled?: boolean; testId?: string }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="btn-main w-full disabled:opacity-60" style={{ borderRadius: 16, background: 'var(--bg-raised)', color: 'var(--text-primary)', borderColor: 'var(--border)', boxShadow: 'none' }} data-testid={testId}>{children}</button>
)
// The line in a blue card that says how things are set.
export const BlueLine = ({ small, big, note, testId }: { small: ReactNode; big: ReactNode; note?: ReactNode; testId?: string }) => (
  <div data-testid={testId}><p className="text-[13px] font-semibold" style={{ color: '#dbe7fb' }}>{small}</p><h3 className="text-[23px] font-bold leading-tight mt-0.5" style={{ color: '#fff', letterSpacing: '-0.03em' }}>{big}</h3>{note && <p className="text-[13px] font-semibold mt-1 leading-snug" style={{ color: '#dbe7fb' }}>{note}</p>}</div>
)
