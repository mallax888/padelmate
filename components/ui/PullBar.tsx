'use client'
// The little bar at the top of a panel that slides up on a phone. It says "pull me down", so it has to work: put it
// first inside the panel, and pulling the panel down closes it, from anywhere on it. Let go early and it springs back.
// A panel with more in it than fits scrolls as usual, and is only pulled from its top.
import { useEffect, useRef } from 'react'

export default function PullBar({ onClose, className = 'mb-3' }: { onClose: () => void; className?: string }) {
  const bar = useRef<HTMLDivElement>(null)
  const close = useRef(onClose); close.current = onClose
  useEffect(() => {
    const panel = bar.current?.parentElement
    if (!panel) return
    let y0 = 0, x0 = 0, dy = 0, path: { y: number; t: number }[] = [], state: 'off' | 'maybe' | 'pull' = 'off'
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const shown = () => !!bar.current?.offsetParent // the bar is hidden on a computer, where the panel sits in the middle
    // Something inside that scrolls by itself, or is dragged or typed in, keeps its own touch.
    const own = (el: Element | null): boolean => {
      for (let e = el; e && e !== panel; e = e.parentElement) {
        if (e.matches('input, textarea, select')) return true
        if (e.scrollTop > 0) return true
      }
      return false
    }
    const start = (e: TouchEvent) => {
      state = e.touches.length === 1 && shown() && panel.scrollTop <= 0 && !own(e.target as Element) ? 'maybe' : 'off'
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; path = []
    }
    const move = (e: TouchEvent) => {
      if (state === 'off') return
      const y = e.touches[0].clientY - y0, x = e.touches[0].clientX - x0
      if (state === 'maybe') {
        if (Math.abs(y) < 6 && Math.abs(x) < 6) return
        if (y <= 0 || Math.abs(x) > y) { state = 'off'; return }
        state = 'pull'; panel.style.animation = 'none'; panel.style.transition = 'none'
      }
      dy = Math.max(0, y)
      path = [...path.filter(s => e.timeStamp - s.t < 90), { y: dy, t: e.timeStamp }]
      panel.style.transform = `translateY(${dy}px)`
      if (e.cancelable) e.preventDefault()
    }
    const end = (e: TouchEvent) => {
      if (state !== 'pull') { state = 'off'; return }
      state = 'off'
      // A flick: how fast the finger was going as it left, not over the whole pull.
      const a = path[0], z = path[path.length - 1]
      const quick = dy > 24 && !!a && z.t > a.t && e.timeStamp - z.t < 60 && (z.y - a.y) / (z.t - a.t) > 0.45
      const go = e.type === 'touchend' && (dy > Math.min(110, panel.offsetHeight / 3) || quick)
      if (still) { panel.style.transform = ''; if (go) close.current(); return }
      panel.style.transition = 'transform .2s ease-out'
      panel.style.transform = go ? 'translateY(110%)' : 'translateY(0)'
      window.setTimeout(() => { if (go) close.current(); else { panel.style.transform = ''; panel.style.transition = '' } }, 200)
    }
    panel.addEventListener('touchstart', start, { passive: true }); panel.addEventListener('touchmove', move, { passive: false })
    panel.addEventListener('touchend', end); panel.addEventListener('touchcancel', end)
    return () => { panel.removeEventListener('touchstart', start); panel.removeEventListener('touchmove', move); panel.removeEventListener('touchend', end); panel.removeEventListener('touchcancel', end) }
  }, [])
  return <div ref={bar} aria-hidden data-testid="pull-bar" className={`mx-auto ${className}`} style={{ width: 42, height: 4, borderRadius: 4, background: 'var(--text-subtle)', opacity: 0.6 }} />
}
