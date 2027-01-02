'use client'
// A panel that is open over the page (notifications, the More menu, the account menu) closes on the phone's Back
// instead of Back leaving the page underneath it, and closes when the page changes. Opening it adds one step to the
// history; Back takes that step and closes it. Closing it any other way removes the step again. `onItsStep`: it is being
// opened again by coming back to the very step it added, so it takes that one instead of adding another.
import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

export function useBackCloses(open: boolean, close: () => void, onItsStep = false): () => void {
  const pathname = usePathname()
  const pushed = useRef(false), took = useRef(false)
  const closeRef = useRef(close); closeRef.current = close
  // A new page: whatever was open closes (the step it added is already behind us).
  useEffect(() => { pushed.current = false; closeRef.current() }, [pathname])
  useEffect(() => {
    if (open && !pushed.current) {
      if (onItsStep && !took.current && window.history.state?.ptPanel) { took.current = pushed.current = true; return }
      try { window.history.pushState({ ...(window.history.state || {}), ptPanel: true }, '') ; pushed.current = true } catch {}
    }
    if (!open && pushed.current) {
      pushed.current = false
      // Closed by a tap (not by Back): take our step off again, unless a page change already moved on.
      try { if (window.history.state?.ptPanel) window.history.back() } catch {}
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onPop = () => { if (pushed.current) { pushed.current = false; closeRef.current() } }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  // Close because the person is going to another page: leave the history alone (the new page goes on top).
  return () => { pushed.current = false; closeRef.current() }
}
