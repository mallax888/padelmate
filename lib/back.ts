'use client'
// Back that works in the installed app too (no browser back button there): if you got here by moving around inside
// PadelTech, it goes to the page you came from; if you opened this page straight from a link, it goes to `fallback`.
// The count of in-app pages is kept per tab in sessionStorage by <NavDepth /> (root layout).
import { stepsOpen } from './use-step-back'
const KEY = 'pt_nav_depth'
export function bumpNavDepth() { try { sessionStorage.setItem(KEY, String(Number(sessionStorage.getItem(KEY) || '0') + 1)) } catch {} }
// Arrived from outside (the payment page, an email): Back must not go out there again, so the count starts over.
export function startNavDepth() {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (nav?.type === 'navigate' && !document.referrer.startsWith(window.location.origin)) sessionStorage.removeItem(KEY)
  } catch {}
}
export function canGoBackInApp() { try { return Number(sessionStorage.getItem(KEY) || '0') > 1 && window.history.length > 1 } catch { return false } }
export function goBackOr(router: { back: () => void; push: (h: string) => void }, fallback: string) {
  if (stepsOpen() > 0) { window.history.back(); return } // part-way through a form: the step before
  if (canGoBackInApp()) { try { sessionStorage.setItem(KEY, String(Math.max(0, Number(sessionStorage.getItem(KEY) || '0') - 2))) } catch {} if (window.history.state?.ptPanel) window.history.go(-2) /* a booking opened on this page is a step of its own: past it, in one tap */; else router.back() }
  else router.push(fallback)
}

// Where Back goes on a page opened straight from a link, with nothing before it: the page it belongs under.
export function parentOf(path: string, home: string): string {
  const p = path.replace(/\/$/, '')
  if (/^\/tournaments\/[^/]+\/(live|score\/)/.test(p)) return p.split('/').slice(0, 3).join('/')
  if (/^\/(chat|rain)\//.test(p)) return '/mybookings'
  if (p === '/admin/courts') return '/admin/setup'
  if (p === '/admin/ball-boy') return '/ball-boy'
  if (p === '/platform') return home
  const under = p.match(/^\/(tournaments|leagues|ladders|players|find-a-game|ball-boy|platform|admin\/guide|admin\/clubs)\/.+/)
  return under ? `/${under[1]}` : home
}
