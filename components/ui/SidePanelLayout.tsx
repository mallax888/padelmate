'use client'

import { useEffect, useRef } from 'react'

// List pages on a computer: the list on the left, a side panel on the right, inside the one page width every page
// shares. The panel's top lines up with the first card of the list (not with the tabs or section label above it):
// mark that card's wrapper with data-panel-anchor, or the first [data-panel-anchor] in the list is used. On a phone
// the panel simply follows the list.
//
// Bottoms line up too: when the two sides end close to each other, the shorter side grows to meet the other: the
// panel's last card, or the main card a page marks with data-panel-end (never a card in a list). Far apart (a long
// list), they're left alone, so a full bookings list never stretches the panel into a tall empty box.
// How far either side may grow to meet the other. Past these, the sides are simply different lengths (a long list).
const GROW_PANEL = 600
const GROW_MAIN = 480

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

      // Bottoms: undo last time's stretch, measure the natural heights, then stretch the shorter side if it's close.
      const panelCards = Array.from(s.querySelectorAll<HTMLElement>('section')).filter(x => !x.parentElement?.closest('section'))
      const panelEnd = panelCards[panelCards.length - 1] ?? null
      // The main side only grows where a page marks its main card with data-panel-end (e.g. the booking question);
      // a list never has its cards stretched.
      const mainEnd = g.querySelector<HTMLElement>('[data-panel-end]')
      if (panelEnd) panelEnd.style.minHeight = ''
      if (mainEnd) mainEnd.style.minHeight = ''
      // A small tip marked data-panel-free keeps its own size: stretched, it's just a tall empty box.
      if (!wide || !first || !panelEnd || panelEnd.dataset.panelFree !== undefined) return
      // Where the main side ends: its marked card, or the anchor (the first card, or the list's wrapper).
      const endEl = mainEnd ?? first
      let endY = endEl.offsetHeight
      for (let el: HTMLElement | null = endEl; el && el !== g; el = el.offsetParent as HTMLElement | null) endY += el.offsetTop
      const gap = Math.round(endY - (s.offsetTop + s.offsetHeight))
      if (gap > 0 && gap <= GROW_PANEL) panelEnd.style.minHeight = `${panelEnd.offsetHeight + gap}px`
      else if (gap < 0 && -gap <= GROW_MAIN && mainEnd) mainEnd.style.minHeight = `${mainEnd.offsetHeight - gap}px`
    }
    place()
    let frame = 0
    const ro = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place) })
    ro.observe(g)
    ro.observe(s)
    const first = g.querySelector<HTMLElement>(anchor)
    if (first) ro.observe(first)
    window.addEventListener('resize', place)
    return () => { cancelAnimationFrame(frame); ro.disconnect(); window.removeEventListener('resize', place) }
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
