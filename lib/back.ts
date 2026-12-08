'use client'
// Back that works in the installed app too (no browser back button there): if you got here by moving around inside
// PadelTech, it goes to the page you came from; if you opened this page straight from a link, it goes to `fallback`.
// The count of in-app pages is kept per tab in sessionStorage by <NavDepth /> (root layout).
const KEY = 'pt_nav_depth'
export function bumpNavDepth() { try { sessionStorage.setItem(KEY, String(Number(sessionStorage.getItem(KEY) || '0') + 1)) } catch {} }
export function canGoBackInApp() { try { return Number(sessionStorage.getItem(KEY) || '0') > 1 && window.history.length > 1 } catch { return false } }
export function goBackOr(router: { back: () => void; push: (h: string) => void }, fallback: string) {
  if (canGoBackInApp()) { try { sessionStorage.setItem(KEY, String(Math.max(0, Number(sessionStorage.getItem(KEY) || '0') - 2))) } catch {} router.back() }
  else router.push(fallback)
}
