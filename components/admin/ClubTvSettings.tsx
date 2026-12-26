'use client'

import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { DEFAULT_SHOW, type TvShow } from '@/lib/club-tv'

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const muted = { color: 'var(--text-muted)' } as const

// Club settings → Club TV: the club's own TV address (set it on the club TV once and leave it), how to set it up,
// and what the screen shows between tournaments.
export default function ClubTvSettings({ venueSlug }: { venueSlug: string }) {
  const [origin, setOrigin] = useState('')
  const [show, setShow] = useState<TvShow>(DEFAULT_SHOW)
  const [ready, setReady] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setOrigin(window.location.origin)
    fetch(`/api/admin/club-tv?venue=${encodeURIComponent(venueSlug)}`, { cache: 'no-store' })
      .then(r => r.json()).then(d => { if (d.show) setShow(d.show); setReady(d.ready !== false) }).catch(() => setReady(false))
  }, [venueSlug])
  const address = `${origin}/tv/${venueSlug}`
  const shown = address.replace(/^https?:\/\//, '')

  const copy = async () => {
    try { await navigator.clipboard.writeText(address); toast.success('Address copied') } catch { toast.error(`Couldn't copy. The address is ${shown}`) }
  }
  const share = async () => {
    const nav = navigator as Navigator & { share?: (d: { title: string; text: string; url: string }) => Promise<void> }
    if (nav.share) { try { await nav.share({ title: 'Club TV address', text: 'Open this on the club TV:', url: address }) } catch { /* closed */ } return }
    void copy()
  }
  const save = async (patch: Partial<TvShow>) => {
    const before = show, next = { ...show, ...patch }
    setShow(next); setBusy(true)
    try {
      const res = await fetch('/api/admin/club-tv', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug, show: next }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setShow(before); toast.error(data.error ?? 'Could not save.') } else toast.success('Saved')
    } catch { setShow(before); toast.error('Could not save. Check your connection and try again.') }
    setBusy(false)
  }
  const Toggle = ({ k, label, sub }: { k: keyof TvShow; label: string; sub: string }) => (
    <div className="flex items-center gap-3 py-2">
      <span className="min-w-0 flex-1"><span className="block text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{label}</span><span className="block text-xs" style={muted}>{sub}</span></span>
      <button type="button" role="switch" aria-checked={show[k]} aria-label={label} disabled={busy || ready === false} onClick={() => void save({ [k]: !show[k] })} data-testid={`tv-show-${k}`}
        className="shrink-0 relative rounded-full disabled:opacity-60"
        style={{ width: 46, height: 28, background: show[k] ? 'var(--today-block-bg)' : 'var(--bg-raised)', boxShadow: show[k] ? 'var(--today-block-shadow)' : 'none', border: '1px solid var(--border)' }}>
        <span aria-hidden className="absolute rounded-full" style={{ top: 3, left: show[k] ? 21 : 3, width: 20, height: 20, background: show[k] ? 'var(--today-block-fg)' : 'var(--text-subtle)', transition: 'left .15s' }} />
      </button>
    </div>
  )

  return (
    <div className="flex flex-col gap-3" data-testid="club-tv-settings">
      <p className="text-xs leading-relaxed" style={muted}>Put this on your club TV once and leave it on. It shows the club screen between tournaments, switches to a tournament by itself 30 minutes before it starts, and goes back afterwards.</p>
      <div className="rounded-[20px] p-5" style={card}>
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-subtle)' }}>Your club TV address</div>
        <div className="text-[18px] font-black mt-1.5" style={{ color: 'var(--text-primary)', letterSpacing: '-0.01em', overflowWrap: 'anywhere' }} data-testid="club-tv-address">{origin ? <>{origin.replace(/^https?:\/\//, '')}/tv/<wbr />{venueSlug}</> : '…'}</div>
        <div className="flex gap-2 mt-4">
          <button type="button" onClick={() => void copy()} className="flex-1 rounded-full font-bold text-sm" style={{ minHeight: 44, background: 'var(--brand-primary)', color: 'var(--brand-primary-on)' }} data-testid="club-tv-copy">Copy address</button>
          <button type="button" onClick={() => void share()} className="flex-1 rounded-full font-bold text-sm" style={{ minHeight: 44, border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>Send it</button>
        </div>
        <a href={`/tv/${venueSlug}`} target="_blank" rel="noopener" className="block text-center text-[13px] font-bold mt-3" style={{ color: 'var(--brand-primary-text)' }} data-testid="club-tv-preview">See what it shows now ›</a>
      </div>
      <div className="rounded-[20px] p-5" style={card}>
        <div className="text-sm font-black" style={{ color: 'var(--text-primary)' }}>How to set it up</div>
        <ol className="list-decimal ml-5 mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>
          <li>On the club TV, open the web browser.</li>
          <li>Type the address above.</li>
          <li>Press the full-screen button and leave it on.</li>
        </ol>
        <p className="text-xs mt-2" style={muted}>No smart TV? A streaming stick (about $70–100) does the job.</p>
      </div>
      <div className="rounded-[20px] px-5 py-3" style={card}>
        <div className="text-sm font-black pt-1" style={{ color: 'var(--text-primary)' }}>Between tournaments show</div>
        {ready === false && <p className="text-xs mt-1" style={{ color: 'var(--warning, #b7791f)' }}>These choices need the 080 database change. Until then everything shows.</p>}
        <Toggle k="events" label="Upcoming events" sub="With spots left, so the last ones sell" />
        <Toggle k="courts" label="Free courts today" sub="The next few hours with a court free" />
        <Toggle k="qr" label="QR code to book" sub="Opens tonight's event if it has spots, or court booking" />
      </div>
      <p className="text-xs text-center" style={muted}>Showing a tournament on another screen? Use Show on a screen on the tournament page.</p>
    </div>
  )
}
