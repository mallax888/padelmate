'use client'
// One choice in a list: a blue tile, a bold line, a quiet line, and a ring that fills lime when picked.
import type { ReactNode } from 'react'

export default function PickRow({ on, onClick, icon, title, sub, extra, testId }: { on: boolean; onClick: () => void; icon?: ReactNode; title: ReactNode; sub?: ReactNode; extra?: ReactNode; testId?: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} data-testid={testId} className="w-full flex items-center gap-3 rounded-[18px] p-3.5 text-left mt-2.5"
      style={{ background: on ? 'rgba(212,245,60,.1)' : 'var(--bg-raised)', border: `1.5px solid ${on ? 'var(--lime-text)' : 'var(--border)'}` }}>
      {icon && <span aria-hidden className="shrink-0 grid place-items-center rounded-[13px] text-white" style={{ width: 42, height: 42, background: 'linear-gradient(165deg,#2f6fd6,#1d3f8d)' }}>{icon}</span>}
      <span className="flex-1 min-w-0">
        <span className="block text-[15.5px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>{title}</span>
        {sub && <span className="block text-[12.5px] mt-1 leading-snug" style={{ color: 'var(--text-muted)' }}>{sub}</span>}
      </span>
      {extra}
      <span aria-hidden className="shrink-0 rounded-full" style={{ width: 22, height: 22, border: on ? '7px solid var(--lime-text)' : '2px solid var(--text-subtle)' }} />
    </button>
  )
}
