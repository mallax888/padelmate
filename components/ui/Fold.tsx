'use client'
// A part of a page that is one row on a phone and opens when tapped, and is simply there on a computer, where there is
// room. A link to it (#poster) opens it.
import { useEffect, useRef, useState, type ReactNode } from 'react'

export default function Fold({ id, icon, title, sub, right, children, testId, startOpen = false, className = '' }: {
  id?: string; icon?: ReactNode; title: string; sub?: string; /** A quiet word on the right, like "2 of 6". */ right?: ReactNode; children: ReactNode; testId?: string; startOpen?: boolean; className?: string
}) {
  const [open, setOpen] = useState(startOpen), box = useRef<HTMLElement>(null)
  useEffect(() => {
    const go = () => { if (id && window.location.hash === `#${id}`) { setOpen(true); setTimeout(() => box.current?.scrollIntoView({ block: 'start' }), 50) } }
    go(); window.addEventListener('hashchange', go)
    return () => window.removeEventListener('hashchange', go)
  }, [id])
  return (
    <section ref={box} id={id} className={`scroll-mt-20 min-w-0 lg:flex lg:flex-col ${className}`} data-testid={testId} data-open={open}>
      <h2 className="m-0 p-0 border-0" style={{ fontFamily: 'inherit', letterSpacing: 'normal' }}>
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="lg:pointer-events-none w-full flex items-center gap-3 px-3.5 lg:px-5 lg:pt-4 py-2.5 text-left" style={{ minHeight: 58 }}>
          {icon && <span aria-hidden className="shrink-0 grid place-items-center rounded-[11px] text-white text-[17px]" style={{ width: 38, height: 38, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>{icon}</span>}
          <span className="flex-1 min-w-0"><span className="block text-[15px] lg:text-[16px] font-bold lg:font-black" style={{ color: 'var(--text-primary)' }}>{title}</span>{sub && <span className="block text-[12.5px] mt-0.5 font-medium" style={{ color: 'var(--text-muted)' }}>{sub}</span>}</span>
          {right && <span className="text-[13px] font-bold whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{right}</span>}
          <span aria-hidden className="lg:hidden text-[20px] leading-none shrink-0 transition-transform" style={{ color: 'var(--text-subtle)', transform: open ? 'rotate(90deg)' : undefined }}>›</span>
        </button>
      </h2>
      <div className={`${open ? '' : 'hidden'} lg:flex lg:flex-col lg:flex-1 px-3.5 lg:px-5 pb-4`}>{children}</div>
    </section>
  )
}
