'use client'
import { useState } from 'react'
import toast from 'react-hot-toast'
import Glyph from '@/components/ui/Glyph'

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
    <button type="button" role="switch" aria-checked={on} onClick={flip} disabled={busy || !ready} data-testid="open-play-alerts"
      className="w-full flex items-center gap-3.5 rounded-[20px] p-4 text-left disabled:opacity-60" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
      <span aria-hidden className="grid place-items-center rounded-[13px] shrink-0" style={{ width: 42, height: 42, background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}><Glyph name="bell" size={20} /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>Tell me when a game opens</span>
        <span className="block text-[13px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>At your level, at your club. At most one alert a day.</span>
      </span>
      <span aria-hidden className="relative shrink-0 rounded-full" style={{ width: 46, height: 28, background: on ? '#d4f53c' : 'var(--text-subtle)' }}>
        <span className="absolute rounded-full" style={{ width: 22, height: 22, top: 3, left: on ? 21 : 3, background: on ? '#17240a' : '#fff', transition: 'left 120ms' }} />
      </span>
    </button>
  )
}
