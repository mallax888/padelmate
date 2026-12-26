'use client'
import { useLayoutEffect, useRef, type ReactNode } from 'react'

// A row of buttons that drops their words (anything marked .fit-word) only when they don't fit, so a crowded row
// (more players, a longer countdown, a narrow phone) shows icons instead of running off the edge. Checked again
// whenever the row changes size.
// `wrap`: instead of dropping words, a crowded row lets its last buttons move down onto their own line.
export default function FitRow({ children, className = '', testId, wrap = false }: { children: ReactNode; className?: string; testId?: string; wrap?: boolean }) {
  const row = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const check = () => {
      el.removeAttribute('data-tight')
      if (el.scrollWidth > el.clientWidth + 1) el.setAttribute('data-tight', '1')
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return <div ref={row} className={`fit-row${wrap ? ' fit-wrap' : ''} ${className}`} data-testid={testId}>{children}</div>
}
