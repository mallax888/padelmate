'use client'
// The gift card, the message, and one button: Add it to my account. Without an account, the button makes one first
// and comes back here.
import { useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import GiftCardFace from '@/components/gift/GiftCardFace'

const niceDate = (iso: string) => new Intl.DateTimeFormat('en-NZ', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))

export default function GiftRedeem({ code, amount, club, venueSlug, from, message, expiresOn, signedIn, state, next }: {
  code: string; amount: string; club: string; venueSlug: string; from: string; message: string | null; expiresOn: string | null
  signedIn: boolean; state: 'open' | 'mine' | 'taken'; next: string
}) {
  const [added, setAdded] = useState(state === 'mine')
  const [busy, setBusy] = useState(false)
  async function add() {
    setBusy(true)
    const res = await fetch('/api/gift-cards/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setBusy(false)
    if (res?.ok) setAdded(true)
    else toast.error(body.error ?? 'Could not add it. Please try again.')
  }
  return (
    <div data-testid="gift-redeem">
      <GiftCardFace amount={amount} club={club} code={code} />
      {message && (
        <div className="mt-4 pl-3" style={{ borderLeft: '3px solid #d4f53c' }}>
          <div className="text-[15px] italic" style={{ color: 'var(--text-primary)' }}>“{message}”</div>
          <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>— {from}</div>
        </div>
      )}
      <div className="mt-5">
        {added ? (
          <div data-testid="gift-added">
            <div className="rounded-[16px] p-4" style={{ background: 'var(--brand-green-muted)', border: '1px solid rgba(34,176,108,.45)' }}>
              <div className="text-[16px] font-extrabold" style={{ color: 'var(--text-primary)' }}>✓ {amount} added</div>
              <div className="text-[13px] mt-0.5" style={{ color: 'var(--text-muted)' }}>In your Padel Wallet, to play at {club}. It comes off your next booking there.</div>
            </div>
            <Link href={`/book?club=${venueSlug}`} className="btn-main btn-main-lime mt-3" style={{ borderRadius: 16 }} data-testid="gift-book">Book a court</Link>
          </div>
        ) : state === 'taken' ? (
          <p className="text-[14px]" style={{ color: 'var(--text-muted)' }} data-testid="gift-taken">This gift card has already been added to an account.</p>
        ) : signedIn ? (
          <button type="button" onClick={add} disabled={busy} className="btn-main btn-main-lime" style={{ borderRadius: 16 }} data-testid="gift-add">{busy ? 'Adding…' : 'Add it to my account'}</button>
        ) : (
          <>
            <Link href={`/auth/signup?next=${encodeURIComponent(next)}`} className="btn-main btn-main-lime" style={{ borderRadius: 16 }} data-testid="gift-signup">Add it to my account</Link>
            <p className="text-[13px] text-center mt-3" style={{ color: 'var(--text-muted)' }}>
              No account yet? It takes 30 seconds, and the {amount} is waiting when you&apos;re done. Already have one? <Link href={`/auth/login?next=${encodeURIComponent(next)}`} className="font-bold" style={{ color: 'var(--brand-primary-text)' }}>Log in</Link>
            </p>
          </>
        )}
        {expiresOn && !added && state !== 'taken' && <p className="text-[12.5px] text-center mt-3" style={{ color: 'var(--text-subtle)' }}>Valid until {niceDate(expiresOn)}.</p>}
      </div>
    </div>
  )
}
