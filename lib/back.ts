'use client'
// Back that works in the installed app too (no browser back button there): if you got here by moving around inside
// PadelTech, it goes to the page you came from; if you opened this page straight from a link, it goes to `fallback`.
// The count of in-app pages is kept per tab in sessionStorage by <NavDepth /> (root layout).
import { stepsOpen } from './use-step-back'
const KEY = 'pt_nav_depth'
const depth = (): number => { try { return Number(sessionStorage.getItem(KEY) || '0') || 0 } catch { return 0 } }
const count = (by: number) => { try { sessionStorage.setItem(KEY, String(Math.max(0, depth() + by))) } catch {} }

let here = '' // the page being shown
let went = false // the phone's Back, a swipe or our own Back is what brought the next page
// First page in this tab: count it, unless it's the same one loaded again. Arrived from outside (the payment page, an
// email): Back must not go out there again, so the count starts over.
export function startNavDepth() {
  here = window.location.pathname
  window.addEventListener('popstate', () => { if (window.location.pathname !== here) went = true })
  let type = 'navigate'
  try { type = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? type } catch {}
  if (type === 'navigate' && !document.referrer.startsWith(window.location.origin)) count(-depth())
  count(type === 'navigate' || depth() === 0 ? 1 : type === 'back_forward' && depth() > 1 ? -1 : 0)
}
export function movedTo(path: string) { if (path === here) return; here = path; count(went ? -1 : 1); if (depth() === 0) count(1); went = false }
export function canGoBackInApp() { try { return depth() > 1 && window.history.length > 1 } catch { return false } }

// Back always leaves the page. The same page can be in the history twice (its own notification tapped, a panel opened on
// it), so a step that lands on it again takes one more; and when no step moves at all, it goes to `fallback`.
export function goBackOr(router: { back: () => void; push: (h: string) => void }, fallback: string) {
  if (stepsOpen() > 0) { window.history.back(); return } // part-way through a form: the step before
  const from = window.location.href, stuck = () => window.location.href === from
  const last = () => { if (stuck()) window.location.assign(fallback) } // even the app's own way there didn't answer
  const toFallback = () => { router.push(fallback); setTimeout(last, 5000) }
  if (!canGoBackInApp()) { toFallback(); return }
  let left = 5, timer: ReturnType<typeof setTimeout>
  const stop = () => { clearTimeout(timer); window.removeEventListener('popstate', step); window.removeEventListener('pagehide', stop) }
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => { stop(); if (stuck()) toFallback() }, 900) }
  const step = () => { if (!stuck() || --left <= 0) { stop(); if (stuck()) toFallback(); return } wait(); window.history.back() }
  window.addEventListener('popstate', step); window.addEventListener('pagehide', stop)
  wait()
  if (window.history.state?.ptPanel) window.history.go(-2) /* a booking opened on this page is a step of its own: past it, in one tap */
  else router.back()
}

// Where Back goes on a page opened straight from a link, with nothing before it: the page it belongs under.
export function parentOf(path: string, home: string): string {
  const p = path.replace(/\/$/, '')
  if (/^\/tournaments\/[^/]+\/(live|score\/)/.test(p)) return p.split('/').slice(0, 3).join('/')
  const game = p.match(/^\/(?:chat|rain)\/([0-9a-f-]{36})$/)
  if (game) return `/mybookings?open=${game[1]}&back=1` // its own booking, opened (if it's still to come)
  if (/^\/(chat|rain)(\/|$)/.test(p)) return '/mybookings'
  if (p === '/admin/courts') return '/admin/setup'
  if (p === '/admin/ball-boy') return '/ball-boy'
  if (p === '/platform') return home
  const under = p.match(/^\/(tournaments|leagues|ladders|players|find-a-game|ball-boy|platform|admin\/guide|admin\/clubs)\/.+/)
  return under ? `/${under[1]}` : home
}
