'use client'
// Clubs that are coming soon to PadelTech: shown under the clubs you can book, greyed, each with "Tell me", which puts
// the player on that club's list (they get an email and an app alert the day it opens).
import { useState } from 'react'
import toast from 'react-hot-toast'

export type SoonClub = { slug: string; name: string; area: string }

export function TellMeButton({ slug, name, waiting: initial }: { slug: string; name: string; waiting: boolean }) {
  const [waiting, setWaiting] = useState(initial)
  const [busy, setBusy] = useState(false)
  async function ask() {
    setBusy(true)
    const res = await fetch('/api/club-soon/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: slug }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) { toast.error(d.error ?? 'Could not save that. Please try again.'); return }
    setWaiting(true); toast.success(`We'll tell you when ${name} opens.`)
  }
  return waiting
    ? <span className="shrink-0 inline-flex items-center rounded-[12px] px-3 min-h-[38px] text-[13px] font-extrabold" style={{ background: 'rgba(34,176,108,.18)', color: '#22b06c' }} data-testid={`soon-waiting-${slug}`}>✓ We&apos;ll tell you</span>
    : <button type="button" onClick={ask} disabled={busy} className="shrink-0 rounded-[12px] px-3.5 min-h-[38px] text-[13px] font-extrabold disabled:opacity-60" style={{ border: '1.5px solid var(--label-blue)', color: 'var(--label-blue)' }} data-testid={`soon-tell-${slug}`}>{busy ? '…' : 'Tell me'}</button>
}

export default function ComingSoonClubs({ clubs, waits }: { clubs: SoonClub[]; waits: string[] }) {
  if (!clubs.length) return null
  return (
    <div className="mt-5" data-testid="coming-soon">
      <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Coming soon to PadelTech</div>
      <div className="rounded-[20px] overflow-hidden" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        {clubs.map((c, i) => (
          <div key={c.slug} className="flex items-center gap-3.5 px-4 py-3.5" style={i ? { borderTop: '1px solid var(--border)' } : undefined} data-testid={`soon-club-${c.slug}`}>
            <span aria-hidden className="shrink-0 inline-flex flex-col items-center justify-center rounded-[14px] font-black" style={{ width: 46, height: 46, background: 'var(--bg-raised)', color: 'var(--text-subtle)' }}>
              <span className="text-[8px]" style={{ letterSpacing: '0.1em' }}>SOON</span><span className="leading-none">·</span>
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-black leading-tight" style={{ color: 'var(--text-muted)' }}>{c.name}</div>
              <div className="text-[12.5px]" style={{ color: 'var(--text-subtle)' }}>{c.area}</div>
            </div>
            <TellMeButton slug={c.slug} name={c.name} waiting={waits.includes(c.slug)} />
          </div>
        ))}
      </div>
      <p className="text-[12.5px] mt-2.5 ml-0.5" style={{ color: 'var(--text-muted)' }}>These clubs can&apos;t be booked yet. Tap Tell me and we&apos;ll let you know the day they open.</p>
    </div>
  )
}
