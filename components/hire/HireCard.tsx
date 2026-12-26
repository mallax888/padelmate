'use client'
// Racket and ball hire, option B: offered straight after booking (the You're booked screen) and on the opened booking,
// up to an hour before the game. Paid as a small second payment; the ticket then says what to pick up at the desk.
import { useState } from 'react'
import toast from 'react-hot-toast'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { MAX_BALLS, MAX_RACKETS } from '@/lib/hire-rules'
import { BallIcon, RacketIcon } from '@/components/ui/Icons'

export type HireOffer = { racketPrice: number | null; ballsPrice: number | null; racketsLeft: number; currency: string }

export { RacketIcon, BallIcon }

function Stepper({ label, value, max, onChange, testId }: { label: string; value: number; max: number; onChange: (n: number) => void; testId: string }) {
  const btn = (on: boolean) => ({ width: 36, height: 36, borderRadius: 999, display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 18,
    background: on ? 'var(--brand-primary)' : 'var(--bg-raised)', color: on ? '#ffffff' : 'var(--text-primary)', border: on ? '1px solid var(--brand-primary)' : '1px solid var(--border)' } as const)
  return (
    <div className="ml-auto flex items-center gap-2 shrink-0" role="group" aria-label={label}>
      <button type="button" aria-label={`One less ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)} style={btn(false)} className="disabled:opacity-40" data-testid={`${testId}-less`}>–</button>
      <span className="text-[16px] font-black text-center" style={{ width: 18, color: 'var(--text-primary)' }} data-testid={`${testId}-count`}>{value}</span>
      <button type="button" aria-label={`One more ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} style={btn(true)} className="disabled:opacity-40" data-testid={`${testId}-more`}>+</button>
    </div>
  )
}

export default function HireCard({ bookingId, offer, onSkip, title = 'Need gear for this game?', highlight = false }: {
  bookingId: string; offer: HireOffer; onSkip?: () => void; title?: string; highlight?: boolean
}) {
  const currency = offer.currency as CurrencyCode
  const [rackets, setRackets] = useState(0)
  const [balls, setBalls] = useState(0)
  const [busy, setBusy] = useState(false)
  const total = Math.round(((offer.racketPrice ?? 0) * rackets + (offer.ballsPrice ?? 0) * balls) * 100) / 100
  const canRackets = offer.racketPrice != null && offer.racketsLeft > 0
  async function pay() {
    if (rackets + balls === 0) return toast.error('Add a racket or some balls first.')
    setBusy(true)
    const res = await fetch('/api/hire', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId, rackets, balls }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (res?.ok && body.url) { window.location.href = body.url; return }
    setBusy(false)
    toast.error(body.error ?? 'Could not open the payment page. Check your connection and try again.')
  }
  const row = 'flex items-center gap-3 py-2.5'
  return (
    <section className="rounded-[20px] p-4 w-full text-left" data-testid="hire-card"
      style={{ background: 'var(--bg-surface)', border: highlight ? '2px solid var(--brand-primary)' : '1px solid var(--border)' }}>
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--label-blue)' }}>{title}</div>
      <p className="text-[12.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Add it now and it&apos;s waiting at the desk. You can add gear up to an hour before the game.</p>
      <div className="mt-1">
        {canRackets && (
          <div className={row}>
            <span className="shrink-0 grid place-items-center rounded-[11px]" style={{ width: 38, height: 38, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}><RacketIcon size={19} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>Racket</span>
              <span className="block text-[12px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{formatPrice(offer.racketPrice!, currency)} · {offer.racketsLeft} left</span>
            </span>
            <Stepper label="racket" value={rackets} max={Math.min(MAX_RACKETS, offer.racketsLeft)} onChange={setRackets} testId="hire-rackets" />
          </div>
        )}
        {offer.ballsPrice != null && (
          <div className={row} style={canRackets ? { borderTop: '1px solid var(--border)' } : undefined}>
            <span className="shrink-0 grid place-items-center rounded-[11px]" style={{ width: 38, height: 38, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}><BallIcon size={19} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>Balls</span>
              <span className="block text-[12px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{formatPrice(offer.ballsPrice, currency)} · tube of 3</span>
            </span>
            <Stepper label="tube of balls" value={balls} max={MAX_BALLS} onChange={setBalls} testId="hire-balls" />
          </div>
        )}
      </div>
      <button type="button" onClick={pay} disabled={busy} className="btn-main btn-main-lime w-full mt-2 disabled:opacity-60" data-testid="hire-pay">
        {busy ? 'Opening…' : total > 0 ? `Add for ${formatPrice(total, currency)}` : 'Add gear'}
      </button>
      {onSkip && (
        <button type="button" onClick={onSkip} className="w-full text-center text-[12.5px] font-bold mt-2.5" style={{ color: 'var(--text-muted)' }} data-testid="hire-skip">No thanks, I&apos;ve got my own</button>
      )}
    </section>
  )
}

// On the ticket once gear is paid for: what to collect.
export function PickupLine({ gear }: { gear: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-[14px] px-3.5 py-2.5" data-testid="hire-pickup" style={{ background: 'var(--brand-primary-muted)', color: 'var(--brand-primary-text)' }}>
      <RacketIcon size={18} />
      <span className="text-[13px] font-extrabold">Pick up at the desk: <span data-testid="hire-gear">{gear}</span></span>
    </div>
  )
}
