'use client'
// Your gift credit, per club, and a box to add a card by its code. Shown on Gift cards and Membership & credits.
import { whyNot } from '@/lib/why'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'

export type WalletLine = { venueSlug: string; venueName: string; cents: number; expiresOn: string | null }

const niceDate = (iso: string) => new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))

export function GiftBalances({ lines }: { lines: WalletLine[] }) {
  if (!lines.length) return null
  return (
    <div className="grid gap-2.5" data-testid="gift-balances">
      {lines.map(l => (
        <div key={l.venueSlug} className="rounded-[16px] p-4 flex items-center justify-between gap-3" data-testid="gift-balance"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <div className="min-w-0">
            <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}>Padel Wallet</div>
            <div className="text-[15px] font-bold mt-0.5 truncate" style={{ color: 'var(--text-primary)' }}>{l.venueName}</div>
            {l.expiresOn && <div className="text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Valid until {niceDate(l.expiresOn)}</div>}
          </div>
          <div className="shrink-0 text-[24px]" style={{ fontFamily: 'var(--font-display), Manrope, sans-serif', fontWeight: 800, color: 'var(--brand-green)' }}>
            {formatPrice(l.cents / 100, currencyForVenueSlug(l.venueSlug))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function AddGiftCode() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  async function add() {
    setBusy(true)
    const res = await fetch('/api/gift-cards/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (!res?.ok) return toast.error(body.error ?? 'Could not add it. Please try again.')
    toast.success(`${formatPrice(body.cents / 100, currencyForVenueSlug(body.venueSlug))} added for ${body.venueName}`)
    setCode('')
    router.refresh()
  }
  return (
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (code.trim()) add() }} data-testid="gift-add-code">
      <input className="input flex-1 min-w-0 uppercase" placeholder="PM-XXXX-XXXX" value={code} onChange={e => setCode(e.target.value)} maxLength={14} aria-label="Gift card code" style={{ letterSpacing: '0.06em' }} />
      <button type="submit" {...whyNot(!busy && !code.trim() && 'Type the gift card code first')} disabled={busy} className="btn-main btn-main-lime shrink-0 disabled:opacity-50" style={{ width: 'auto', minHeight: 40, padding: '0 16px', borderRadius: 12 }}>{busy ? 'Adding…' : 'Add'}</button>
    </form>
  )
}
