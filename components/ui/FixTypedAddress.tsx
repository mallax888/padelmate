'use client'
import { useEffect } from 'react'

// A typed address with a stray full stop or comma on the end ("/tv."), or in capitals ("/TV"), lands here.
// Quietly try the tidied-up address instead. Only ever moves once, so a real "not found" stays put.
export function tidyPath(path: string): string {
  const stripped = path.replace(/[.,;:!)\]'"]+$/, '')
  return /[A-Z]/.test(stripped) ? stripped.toLowerCase() : stripped
}
export default function FixTypedAddress() {
  useEffect(() => {
    const { pathname, search, hash } = window.location
    const tidy = tidyPath(pathname)
    if (tidy && tidy !== pathname) window.location.replace(tidy + search + hash)
  }, [])
  return null
}
