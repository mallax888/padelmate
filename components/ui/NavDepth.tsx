'use client'
// Counts the pages visited inside PadelTech in this tab, so Back knows whether there is an in-app page to go back to.
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { bumpNavDepth } from '@/lib/back'
export default function NavDepth() {
  const pathname = usePathname()
  useEffect(() => { bumpNavDepth() }, [pathname])
  return null
}
