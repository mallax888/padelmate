'use client'
import { useEffect } from 'react'

// Going back from Stripe's page can bring this page back exactly as it was left: the Pay button still saying it's opening,
// and nothing about what happened since. Load it fresh instead. (The booking screen keeps what was picked; it copes itself.)
export default function CameBack() {
  useEffect(() => {
    const on = (e: PageTransitionEvent) => { if (e.persisted && !window.location.pathname.startsWith('/book')) window.location.reload() }
    window.addEventListener('pageshow', on)
    return () => window.removeEventListener('pageshow', on)
  }, [])
  return null
}
