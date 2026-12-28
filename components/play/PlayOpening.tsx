'use client'
// The player's opening page: LET'S PLAY over a glowing padel court, the ball dropping onto it, and the next game
// rising from the bottom with a live countdown. Tap it (or swipe up) for Home. Nothing booked: a lime Book a court.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Logo } from '@/components/ui/BrandMark'
import Avatar from '@/components/ui/Avatar'

export type NextGame = { startsAt: number; line: string; court: string; club: string; with: string; unpaid?: { minutes: number; amount: string; bookingId: string } }

const pad = (n: number) => String(n).padStart(2, '0')
function countdown(ms: number): string {
  if (ms <= 0) return 'Now'
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(s % 60)}`
}

export default function PlayOpening({ next, hello, name, photo }: { next: NextGame | null; hello: string; name: string | null; photo: string | null }) {
  const router = useRouter()
  const [now, setNow] = useState<number | null>(null)
  const touchY = useRef<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    router.prefetch('/home')
    return () => clearInterval(t)
  }, [router])
  const open = () => router.push('/home')
  const kickOff = next && now !== null ? countdown(next.startsAt - now) : next ? '' : ''

  return (
    <main className="relative min-h-[100dvh] overflow-hidden text-white select-none" style={{ background: '#14181d' }} data-testid="play-opening"
      onTouchStart={e => { touchY.current = e.touches[0].clientY }}
      onTouchEnd={e => { if (touchY.current !== null && touchY.current - e.changedTouches[0].clientY > 60 && next) open(); touchY.current = null }}>
      <style dangerouslySetInnerHTML={{ __html: `
        html, body { background: #14181d; color-scheme: dark; scrollbar-gutter: auto; overflow-y: auto; }
        /* The ball drops in, bounces twice (squashing as it lands), then winks: a twinkle of light and a brighter glow. 2.6s, once. */
        @keyframes pt-drop { 0% { transform: translateY(-320px); opacity: 0; animation-timing-function: cubic-bezier(.5,0,1,1) } 4% { opacity: 1 }
          18% { transform: translateY(0); animation-timing-function: cubic-bezier(0,0,.5,1) } 31% { transform: translateY(-100px); animation-timing-function: cubic-bezier(.5,0,1,1) }
          44% { transform: translateY(0); animation-timing-function: cubic-bezier(0,0,.5,1) } 53% { transform: translateY(-30px); animation-timing-function: cubic-bezier(.5,0,1,1) }
          62%, 100% { transform: translateY(0); opacity: 1 } }
        @keyframes pt-squash { 0%, 17% { transform: scale(.94, 1.08) } 19% { transform: scale(1.18, .8) } 23% { transform: scale(.97, 1.04) } 28%, 43% { transform: scale(1) }
          45.5% { transform: scale(1.1, .88) } 50%, 61% { transform: scale(1) } 63.5% { transform: scale(1.05, .94) } 68%, 100% { transform: scale(1) } }
        @keyframes pt-glow { 0%, 72% { opacity: 0; transform: scale(.6) } 82% { opacity: 1; transform: scale(1) } 96%, 100% { opacity: 0; transform: scale(.9) } }
        @keyframes pt-spark { 0%, 72% { opacity: 0; transform: scale(0) rotate(-20deg) } 82% { opacity: 1; transform: scale(1.15) rotate(0) } 93%, 100% { opacity: 0; transform: scale(0) rotate(20deg) } }
        @keyframes pt-shadow { 0% { opacity: 0; transform: scale(.3) } 18% { opacity: .55; transform: scale(1) } 31% { opacity: .25; transform: scale(.6) }
          44% { opacity: .55; transform: scale(1) } 53% { opacity: .4; transform: scale(.85) } 62%, 100% { opacity: .55; transform: scale(1) } }
        @keyframes pt-rise { from { transform: translateY(40px); opacity: 0 } to { transform: none; opacity: 1 } }
        @keyframes pt-in { from { transform: translateY(14px); opacity: 0 } to { transform: none; opacity: 1 } }
        .pt-ball { animation: pt-drop 2.6s .15s both }
        .pt-squash { transform-origin: 50% 100%; animation: pt-squash 2.6s .15s both }
        .pt-glow { animation: pt-glow 2.6s .15s both }
        .pt-spark { animation: pt-spark 2.6s .15s both; background: #fff; filter: drop-shadow(0 0 6px #fff);
          clip-path: polygon(50% 0, 58% 42%, 100% 50%, 58% 58%, 50% 100%, 42% 58%, 0 50%, 42% 42%) }
        .pt-shadow { animation: pt-shadow 2.6s .15s both }
        .pt-rise { animation: pt-rise .6s cubic-bezier(.2,.8,.2,1) .7s both }
        .pt-in { animation: pt-in .6s ease both }
        @media (prefers-reduced-motion: reduce) { .pt-ball, .pt-squash, .pt-shadow, .pt-rise, .pt-in { animation: none } .pt-spark, .pt-glow { display: none } }
      ` }} />
      {/* The glow and the court. */}
      <div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(120% 70% at 50% 0%, #3a7bea 0%, #1d3f8d 48%, #14181d 90%)' }} />
      <svg aria-hidden className="absolute left-1/2" style={{ top: '38%', transform: 'translateX(-50%) perspective(440px) rotateX(56deg)', opacity: 0.55 }} width="250" height="300" viewBox="0 0 270 330">
        <rect x="10" y="10" width="250" height="310" rx="6" fill="rgba(47,111,214,.25)" stroke="#fff" strokeWidth="3" />
        <line x1="10" y1="165" x2="260" y2="165" stroke="#d4f53c" strokeWidth="6" />
        <line x1="10" y1="92" x2="260" y2="92" stroke="#fff" strokeWidth="2" />
        <line x1="10" y1="238" x2="260" y2="238" stroke="#fff" strokeWidth="2" />
        <line x1="135" y1="92" x2="135" y2="238" stroke="#fff" strokeWidth="2" />
      </svg>
      <div aria-hidden className="absolute" style={{ left: '56%', top: '50%' }}>
        <div className="pt-shadow absolute rounded-full" style={{ width: 52, height: 14, left: 3, top: 70, background: 'rgba(0,0,0,.5)', filter: 'blur(6px)' }} />
        <div className="pt-ball relative" data-testid="play-ball">
          <div className="pt-glow absolute rounded-full pointer-events-none" style={{ left: -51, top: -51, width: 160, height: 160, opacity: 0, background: 'radial-gradient(circle, rgba(212,245,60,.55) 0%, rgba(212,245,60,.18) 40%, rgba(212,245,60,0) 70%)' }} />
          <div className="pt-squash relative rounded-full" style={{ width: 58, height: 58, background: 'radial-gradient(circle at 35% 30%, #f0ff8a 0%, #d4f53c 45%, #9fc21a 100%)', boxShadow: '0 0 50px rgba(212,245,60,.6)' }} />
          <div className="pt-spark absolute" style={{ right: -10, top: -16, width: 30, height: 30, opacity: 0 }} />
        </div>
      </div>

      <div className="relative z-10 flex flex-col min-h-[100dvh] max-w-[480px] mx-auto px-4">
        <div className="flex items-center justify-between pt-4">
          <Logo height={24} tone="dark" />
          <Link href="/home" aria-label="Home" className="rounded-full" style={{ boxShadow: '0 0 0 2px rgba(255,255,255,.3)' }}><Avatar name={name} photoUrl={photo} size={34} /></Link>
        </div>

        <div className="pt-in text-center mt-[8vh]">
          <div className="text-[12px] font-black" style={{ letterSpacing: '0.16em', color: '#dbe7ff' }} data-testid="play-line">{next ? next.line : hello}</div>
          {/* Not an <h1>: the app's page-title style (dark text, a blue bar) would take over this big white headline. */}
          <div role="heading" aria-level={1} className="font-black mt-2" style={{ fontSize: 'clamp(64px, 21vw, 96px)', lineHeight: 0.86, letterSpacing: '-0.045em', color: '#ffffff' }} data-testid="play-headline">
            {next?.unpaid ? <>ALMOST<br />THERE<span style={{ color: '#d4f53c' }}>.</span></> : <>LET&apos;S<br />PLAY<span style={{ color: '#d4f53c' }}>.</span></>}
          </div>
        </div>

        <div className="flex-1" />

        <div className="pt-rise pb-6">
          {next?.unpaid ? (
            <div data-testid="play-unpaid" className="w-full rounded-[22px] p-3.5" style={{ background: 'linear-gradient(135deg,#2f6fd6,#1d3f8d)', border: '1px solid rgba(255,255,255,.14)', boxShadow: '0 -10px 40px rgba(0,0,0,.45)' }}>
              <span className="block text-[10.5px] font-black" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>COURT {next.court}{next.unpaid.minutes > 0 ? ` · HELD ${next.unpaid.minutes} MIN` : ''}</span>
              <span className="block text-[19px] font-black mt-0.5 text-white">Finish paying to lock it in</span>
              <Link href={`/mybookings?open=${next.unpaid.bookingId}`} data-testid="play-finish-pay" className="mt-2.5 w-full rounded-full flex items-center justify-center text-[15px] font-black" style={{ minHeight: 48, background: '#d4f53c', color: '#14181d' }}>
                Finish paying · {next.unpaid.amount}
              </Link>
            </div>
          ) : next ? (
            <button type="button" onClick={open} data-testid="play-next" aria-label="Your next game. Open Home"
              className="w-full text-left rounded-[22px] p-3.5 flex items-center gap-3"
              style={{ background: 'linear-gradient(135deg,#2f6fd6,#1d3f8d)', border: '1px solid rgba(255,255,255,.14)', boxShadow: '0 -10px 40px rgba(0,0,0,.45)' }}>
              <span className="w-[50px] h-[50px] rounded-[13px] bg-white flex flex-col items-center justify-center leading-none shrink-0" style={{ color: '#1d3f8d' }}>
                <span className="text-[8.5px] font-black" style={{ letterSpacing: '0.1em' }}>COURT</span>
                <span className="text-[22px] font-black">{next.court}</span>
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[10.5px] font-black" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>KICK-OFF IN</span>
                <span className="block text-[27px] font-black leading-tight" style={{ letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }} data-testid="play-countdown">{kickOff || '\u00a0'}</span>
                <span className="block text-[12.5px] font-bold truncate" style={{ color: '#cfe0ff' }}>{[next.club, next.with].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: '#d4f53c', color: '#14181d' }} aria-hidden>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </span>
            </button>
          ) : (
            <>
              <Link href="/book" data-testid="play-book" className="w-full rounded-full px-5 py-4 flex items-center justify-between" style={{ background: '#d4f53c', color: '#14181d' }}>
                <span><span className="block text-[17px] font-black">Book a court</span><span className="block text-[12.5px] font-extrabold" style={{ opacity: 0.7 }}>or find a game at your level</span></span>
                <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: '#14181d', color: '#d4f53c' }} aria-hidden>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </span>
              </Link>
            </>
          )}
          <Link href="/home" className="block text-center text-[13px] font-bold mt-3 py-1" style={{ color: 'rgba(255,255,255,.6)' }} data-testid="play-skip">{next ? <>{/* A phone says tap or swipe; a computer with a mouse says click. */}<span className="[@media(hover:hover)_and_(pointer:fine)]:hidden">Tap or swipe up for Home</span><span className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline">Click for Home</span></> : 'Skip to Home'}</Link>
        </div>
      </div>
    </main>
  )
}
