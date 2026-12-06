'use client'

import { useEffect, useRef } from 'react'

// List pages on a computer: the list on the left, a side panel on the right, inside the one page width every page
// shares. The panel's top lines up with the first card of the list (not with the tabs or section label above it):
// mark that card's wrapper with data-panel-anchor, or the first [data-panel-anchor] in the list is used. On a phone
// the panel simply follows the list.
export default function SidePanelLayout({ children, panel, panelFirstOnPhone = false, anchor = '[data-panel-anchor]' }: {
  children: React.ReactNode
  panel: React.ReactNode
  panelFirstOnPhone?: boolean
  anchor?: string // which element in the list the panel lines up with (the first match)
}) {
  const grid = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLElement>(null)
  useEffect(() => {
    const g = grid.current, s = side.current
    if (!g || !s) return
    const place = () => {
      const first = g.querySelector<HTMLElement>(anchor)
      const wide = window.matchMedia('(min-width: 1024px)').matches
      // Measured by layout position, not on-screen position, so a card mid fade-in (slid down a little) isn't misread.
      let y = 0
      for (let el: HTMLElement | null = first; el && el !== g; el = el.offsetParent as HTMLElement | null) y += el.offsetTop
      const offset = wide && first ? Math.max(0, Math.round(y)) : 0
      s.style.marginTop = offset ? `${offset}px` : ''
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(g)
    window.addEventListener('resize', place)
    return () => { ro.disconnect(); window.removeEventListener('resize', place) }
  }, [anchor])
  return (
    <div ref={grid} className="relative grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] items-start" data-testid="side-panel-layout">
      <div className={`min-w-0 ${panelFirstOnPhone ? 'order-2 lg:order-1' : ''}`}>{children}</div>
      <aside ref={side} className={`min-w-0 flex flex-col gap-4 ${panelFirstOnPhone ? 'order-1 lg:order-2' : ''}`} data-testid="side-panel">{panel}</aside>
    </div>
  )
}

// A side panel card, the same look on every page.
export function PanelCard({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="rounded-[20px] p-5 flex flex-col gap-2.5" data-testid={testId}
      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--text-subtle)' }}>{title}</div>
      {children}
    </section>
  )
}

export function PanelRow({ label, value, strong }: { label: string; value: React.ReactNode; strong?: string }) {
  return (
    <div className="flex justify-between gap-3 text-[14px]">
      <span style={{ color: 'var(--text-muted)' }}>{label}</span>
      <b className="text-right" style={{ color: strong ?? 'var(--text-primary)' }}>{value}</b>
    </div>
  )
}
