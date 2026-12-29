'use client'
// Ball Boy's round button, bottom corner, on a phone (a computer has him in the sidebar). It slips away while you scroll
// down and comes back when you scroll up, and stays off the pages where you're paying, typing or scoring.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Boy } from '@/components/ballboy/Art'

const AWAY = [/^\/(book|chat|ball-boy|rain)(\/|$)/, /^\/admin\/ball-boy/, /^\/platform/, /^\/tournaments\/[^/]+\/(score|live)/, /\/new$/]

export default function BallBoyButton() {
  const path = usePathname() ?? '', [away, setAway] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      if (Math.abs(y - last) < 8) return
      setAway(y > last && y > 40); last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => setAway(false), [path])
  if (AWAY.some(r => r.test(path))) return null
  return (
    <Link href="/ball-boy" aria-label="Ball Boy: tell the club something" data-testid="ball-boy-button" tabIndex={away ? -1 : undefined}
      className="ball-boy-button md:hidden fixed right-3.5 rounded-full flex items-center justify-center"
      style={{ bottom: 'calc(82px + env(safe-area-inset-bottom))', width: 62, height: 62, zIndex: 40, background: 'radial-gradient(circle at 40% 25%, #3b434f, #1c2129)', border: '2.5px solid #d4f53c', boxShadow: '0 10px 26px rgba(0,0,0,.45)',
       
        transform: away ? 'translateY(170px)' : 'none', opacity: away ? 0 : 1, pointerEvents: away ? 'none' : 'auto', transition: 'transform .25s ease, opacity .25s ease' }}>
      <Boy size={52} />
    </Link>
  )
}
