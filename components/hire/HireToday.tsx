'use client'
// Today › Hire today: the gear paid for in the app, in game order. Hand out when they collect it, Back when the rackets
// come back (balls are theirs to keep). A tap made by mistake can be undone.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { fmtClock } from '@/lib/clock'
import type { DeskState } from '@/lib/hire-rules'
import { RacketIcon } from '@/components/ui/Icons'

export type DeskHireRow = { id: string; time: string; court: string; who: string; gear: string; rackets: number; state: DeskState }

const PILL: Record<DeskState, { text: string; bg: string; fg: string }> = {
  todo: { text: 'To hand out', bg: 'var(--brand-yellow-muted)', fg: 'var(--busy-amber)' },
  out: { text: 'Out', bg: 'var(--brand-primary-muted)', fg: 'var(--brand-primary-text)' },
  done: { text: 'Done', bg: 'var(--brand-green-muted)', fg: 'var(--brand-green)' },
}

export default function HireToday({ venueSlug, rows }: { venueSlug: string; rows: DeskHireRow[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  async function act(id: string, action: 'out' | 'back' | 'undo') {
    setBusy(id)
    const res = await fetch('/api/hire/desk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, hireId: id, action }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(null)
    if (!res?.ok) return toast.error(body.error ?? 'Could not save that. Check your connection and try again.')
    toast.success(action === 'out' ? 'Handed out' : action === 'back' ? 'Rackets back' : 'Undone')
    router.refresh()
  }
  const left = rows.filter(r => r.state === 'todo').length
  return (
    <section className="rounded-[20px] overflow-hidden mb-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="hire-today">
      <div className="flex items-center gap-2 px-3.5 pt-3.5 pb-2">
        <span className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Hire today</span>
        <span className="ml-auto text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>{left === 0 ? 'All handed out' : `${left} to hand out`}</span>
      </div>
      {rows.map(r => (
        <div key={r.id} className="flex items-center gap-3 px-3.5 py-3" style={{ borderTop: '1px solid var(--border)' }} data-testid="hire-row" data-state={r.state}>
          <span className="shrink-0 grid place-items-center rounded-[11px]" style={{ width: 44, height: 44, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}><RacketIcon size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{r.who}</span>
            <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>{fmtClock(r.time)} · {r.court} · {r.gear}</span>
            <span className="inline-block mt-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold" style={{ background: PILL[r.state].bg, color: PILL[r.state].fg }}>{PILL[r.state].text}</span>
          </span>
          {r.state === 'todo' && <button type="button" disabled={busy === r.id} onClick={() => act(r.id, 'out')} className="shrink-0 rounded-full px-3.5 text-[12.5px] font-extrabold disabled:opacity-60" style={{ minHeight: 40, background: '#d4f53c', color: '#17240a' }} data-testid="hire-out">Hand out</button>}
          {r.state === 'out' && <button type="button" disabled={busy === r.id} onClick={() => act(r.id, 'back')} className="shrink-0 rounded-full px-3.5 text-[12.5px] font-extrabold disabled:opacity-60" style={{ minHeight: 40, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} data-testid="hire-back">Back</button>}
          {r.state === 'done' && <button type="button" disabled={busy === r.id} onClick={() => act(r.id, 'undo')} className="shrink-0 text-[12px] font-bold disabled:opacity-60" style={{ color: 'var(--text-muted)' }} data-testid="hire-undo">Undo</button>}
        </div>
      ))}
    </section>
  )
}
