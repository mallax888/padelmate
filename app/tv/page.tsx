'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { cleanCode } from '@/lib/americano-live'
import BackLink from '@/components/ui/BackLink'

// Type this page's address into the TV's browser, then the 6-character code shown on the organiser's phone.
export default function TvCode() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  async function go(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setProblem('')
    try {
      const r = await fetch(`/api/tournaments/screen-code?code=${cleanCode(code)}`)
      const d = await r.json().catch(() => ({}))
      if (r.ok && d.id) router.push(`/t/${d.id}/tv`); else setProblem(d.error ?? 'Something went wrong. Try again.')
    } catch { setProblem('No connection. Try again.') }
    setBusy(false)
  }
  return (
    <main className="min-h-screen grid place-items-center p-6 text-white relative" style={{ background: 'radial-gradient(120% 140% at 50% 0%, #1d3f8d, #0c1736 70%)' }}>
      <BackLink fallback="/tournaments" className="absolute top-6 left-6" style={{ color: '#ffffffcc' }} />
      <form onSubmit={go} className="w-full max-w-[560px] text-center" data-testid="tv-code-page">
        <div className="text-[clamp(26px,4vw,48px)] font-black">Show a tournament on this screen</div>
        <p className="text-[clamp(14px,1.6vw,20px)] opacity-80 mt-2">Type the code from the organiser&apos;s phone (Show on a screen).</p>
        <input value={code} onChange={e => setCode(cleanCode(e.target.value))} autoFocus inputMode="text" autoComplete="off" aria-label="Screen code" data-testid="tv-code"
          className="mt-6 w-full text-center rounded-2xl py-4 text-[clamp(32px,5vw,64px)] font-black tracking-[0.3em] uppercase" style={{ background: '#ffffff14', border: '2px solid #ffffff33', color: '#fff' }} placeholder="ABC123" />
        {problem && <p role="alert" className="mt-3 font-bold" style={{ color: '#ffb547' }}>{problem}</p>}
        <button type="submit" disabled={code.length !== 6 || busy} data-testid="tv-code-go" className="mt-5 w-full rounded-full py-4 text-[clamp(16px,2vw,24px)] font-black disabled:opacity-50" style={{ background: '#d4f53c', color: '#0b1220' }}>{busy ? 'Opening…' : 'Show it'}</button>
      </form>
    </main>
  )
}
