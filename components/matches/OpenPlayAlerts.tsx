'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'

// "Tell me when a game opens": for players who'd rather join than organise (database 061).
export default function OpenPlayAlerts({ initial, ready }: { initial: boolean; ready: boolean }) {
  const [on, setOn] = useState(initial)
  const [busy, setBusy] = useState(false)
  const flip = async () => {
    setBusy(true)
    const next = !on
    const res = await fetch('/api/open-play/alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: next }) }).catch(() => null)
    setBusy(false)
    if (!res?.ok) { toast.error((await res?.json().catch(() => ({})))?.error ?? 'Could not save. Please try again.'); return }
    setOn(next)
    toast.success(next ? "We'll tell you when a game at your level opens" : 'Game alerts off')
  }
  return (
    <>
      <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>We&apos;ll tell you when a game at your level opens at your club. At most one alert a day.</p>
      <button type="button" role="switch" aria-checked={on} onClick={flip} disabled={busy || !ready} data-testid="open-play-alerts"
        className="flex items-center gap-3 rounded-[14px] p-3 text-left disabled:opacity-60" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
        <span aria-hidden className="relative shrink-0 rounded-full" style={{ width: 44, height: 26, background: on ? '#d4f53c' : 'var(--border)' }}>
          <span className="absolute rounded-full" style={{ width: 20, height: 20, top: 3, left: on ? 21 : 3, background: on ? '#17240a' : 'var(--text-subtle)', transition: 'left 120ms' }} />
        </span>
        <span className="text-[14px] font-bold" style={{ color: 'var(--text-primary)' }}>Tell me when a game opens</span>
      </button>
    </>
  )
}
