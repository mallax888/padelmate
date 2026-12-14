'use client'
// Check-in on Today: "Arrived" on each game in Next up, and a card for games that started with nobody checked in
// ("They're here" or "No-show"). Only records what happened; nothing is charged or refunded.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { fmtClock } from '@/lib/clock'

async function post(url: string, body: object): Promise<any | null> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const d = res ? await res.json().catch(() => ({})) : {}
  if (!res?.ok) { toast.error(d.error ?? 'Could not save. Please try again.'); return null }
  return d
}
const at = (iso: string) => new Date(iso).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase()

export function CheckInButton({ bookingId, arrivedAt }: { bookingId: string; arrivedAt: string | null }) {
  const router = useRouter()
  const [when, setWhen] = useState(arrivedAt)
  const [busy, setBusy] = useState(false)
  async function toggle() {
    setBusy(true)
    const d = await post('/api/admin/check-in', { bookingId, arrived: !when })
    setBusy(false)
    if (d) { setWhen(d.at ?? null); router.refresh() }
  }
  return when ? (
    <button type="button" onClick={toggle} disabled={busy} title="Tap to undo" data-testid="checked-in"
      className="rounded-full px-3 text-[12.5px] font-black whitespace-nowrap disabled:opacity-50" style={{ minHeight: 34, background: 'rgba(34,176,108,.15)', color: 'var(--go-text)' }}>✓ Arrived {at(when)}</button>
  ) : (
    <button type="button" onClick={toggle} disabled={busy} data-testid="check-in"
      className="rounded-full px-3.5 text-[13px] font-black whitespace-nowrap disabled:opacity-50" style={{ minHeight: 34, background: 'var(--brand-primary)', color: '#fff' }}>Arrived</button>
  )
}

export type LateGame = { id: string; start: string; courtName: string; bookerName: string | null; minutesAgo: number }
export function NotCheckedIn({ games }: { games: LateGame[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  if (!games.length) return null
  async function act(id: string, here: boolean) {
    setBusy(id)
    const d = here ? await post('/api/admin/check-in', { bookingId: id, arrived: true }) : await post('/api/admin/booking-no-show', { bookingId: id, noShow: true })
    setBusy(null)
    if (d) { toast.success(here ? 'Checked in.' : 'Marked as a no-show.'); router.refresh() }
  }
  return (
    <div className="flex flex-col gap-2" data-testid="not-checked-in">
      {games.map(g => (
        <div key={g.id} className="rounded-[20px] p-4" style={{ background: 'rgba(245,158,11,.10)', border: '1px solid rgba(245,158,11,.35)' }}>
          <div className="text-[11px] font-black uppercase" style={{ letterSpacing: '0.12em', color: 'var(--busy-amber)' }}>Not checked in</div>
          <div className="text-[16px] font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>{fmtClock(g.start)} · {g.courtName}{g.bookerName ? ` · ${g.bookerName}` : ''}</div>
          <div className="text-[13.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Started {g.minutesAgo} minute{g.minutesAgo === 1 ? '' : 's'} ago. Mark as a no-show?</div>
          <div className="grid grid-cols-2 gap-2 mt-3">
            <button type="button" disabled={busy !== null} onClick={() => act(g.id, true)} className="rounded-full text-[14px] font-extrabold disabled:opacity-50" style={{ minHeight: 44, background: 'var(--bg-surface)', color: 'var(--text-primary)', border: '1px solid var(--border)' }} data-testid="late-here">They&apos;re here</button>
            <button type="button" disabled={busy !== null} onClick={() => act(g.id, false)} className="rounded-full text-[14px] font-black disabled:opacity-50" style={{ minHeight: 44, background: 'var(--text-primary)', color: 'var(--bg-surface)' }} data-testid="late-no-show">No-show</button>
          </div>
        </div>
      ))}
    </div>
  )
}
