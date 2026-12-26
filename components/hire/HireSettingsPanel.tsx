'use client'
// Club settings › Hire: on or off, the price of a racket and of a tube of balls, and how many rackets the club has.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import type { HireSettings } from '@/lib/hire-rules'
import type { CurrencyCode } from '@/lib/currency'

export default function HireSettingsPanel({ venueSlug, settings, currency }: { venueSlug: string; settings: HireSettings; currency: CurrencyCode }) {
  const router = useRouter()
  const [on, setOn] = useState(settings.enabled)
  const [racket, setRacket] = useState(settings.racketPrice?.toString() ?? '')
  const [stock, setStock] = useState(settings.racketStock ? String(settings.racketStock) : '')
  const [balls, setBalls] = useState(settings.ballsPrice?.toString() ?? '')
  const [busy, setBusy] = useState(false)
  const sign = currency === 'zar' ? 'R' : '$'
  async function save() {
    setBusy(true)
    const res = await fetch('/api/admin/hire', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ venueSlug, enabled: on, racketPrice: racket, racketStock: stock || 0, ballsPrice: balls }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) return toast.error(body.error ?? 'Could not save. Check your connection and try again.')
    toast.success(on ? 'Hire is on' : 'Hire saved (off)')
    router.refresh()
  }
  const field = (label: string, value: string, set: (v: string) => void, testId: string, opts: { prefix?: string; placeholder: string; hint: string }) => (
    <label className="block">
      <span className="block text-[13px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{label}</span>
      <span className="flex items-center gap-2 mt-1.5">
        {opts.prefix && <span className="text-[15px] font-bold" style={{ color: 'var(--text-muted)' }}>{opts.prefix}</span>}
        <input className="input" inputMode="decimal" value={value} onChange={e => set(e.target.value)} placeholder={opts.placeholder} aria-label={label} data-testid={testId} style={{ maxWidth: 140 }} />
      </span>
      <span className="block text-[12px] mt-1" style={{ color: 'var(--text-muted)' }}>{opts.hint}</span>
    </label>
  )
  return (
    <div className="flex flex-col gap-4" data-testid="hire-settings">
      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>After booking, players can add a racket or a tube of balls and pay for it in the app. Your desk sees what to hand out on Today. The money comes to you with the court.</p>
      <div className="flex items-center gap-3 rounded-[16px] p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <span className="min-w-0">
          <span className="block text-[14px] font-extrabold" style={{ color: 'var(--text-primary)' }}>Offer hire in the app</span>
          <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>{on ? 'Players see it after booking' : 'Nobody sees it'}</span>
        </span>
        <button type="button" role="switch" aria-checked={on} aria-label="Offer hire in the app" onClick={() => setOn(v => !v)} data-testid="hire-switch"
          className="ml-auto shrink-0 relative rounded-full" style={{ width: 50, height: 30, background: on ? 'var(--brand-primary)' : 'var(--border)' }}>
          <span aria-hidden className="absolute rounded-full" style={{ top: 3, left: on ? 23 : 3, width: 24, height: 24, background: '#ffffff', transition: 'left .15s' }} />
        </button>
      </div>
      {field('Racket hire, each', racket, setRacket, 'hire-racket-price', { prefix: sign, placeholder: '5.00', hint: 'Leave empty if you don’t hire out rackets.' })}
      {field('Rackets you have', stock, setStock, 'hire-racket-stock', { placeholder: '6', hint: 'We stop offering them when they’re all taken at that time.' })}
      {field('Tube of balls', balls, setBalls, 'hire-balls-price', { prefix: sign, placeholder: '8.00', hint: 'Players keep the balls. Leave empty if you don’t sell them.' })}
      <button type="button" onClick={save} disabled={busy} className="btn-main disabled:opacity-60" data-testid="hire-save">{busy ? 'Saving…' : 'Save'}</button>
    </div>
  )
}
