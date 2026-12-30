'use client'
// The box that adds a gift card by its code. Shown on Padel Wallet.
import { whyNot } from '@/lib/why'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { formatPrice, currencyForVenueSlug } from '@/lib/currency'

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
