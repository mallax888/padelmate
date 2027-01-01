'use client'
// Counts the pages visited inside PadelTech in this tab, so Back knows whether there is an in-app page to go back to.
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { movedTo, startNavDepth } from '@/lib/back'

let started = false
export default function NavDepth() {
  const pathname = usePathname()
  useEffect(() => { if (!started) { started = true; startNavDepth() } else movedTo(pathname) }, [pathname])
  return null
}
