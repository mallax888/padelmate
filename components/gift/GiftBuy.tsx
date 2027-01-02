'use client'
// Gift padel: buy a gift card for one club. The club (it opens on your own), how much, who it's for and a message,
// and when it's emailed. Paid on the blue PAY button, like everything else.
import Link from 'next/link'
import { useState } from 'react'
import toast from 'react-hot-toast'
import ClubPicker from '@/components/ui/ClubPicker'
import Glyph from '@/components/ui/Glyph'
import GiftCardFace from '@/components/gift/GiftCardFace'
import PayButton from '@/components/ui/PayButton'
import SidePanelLayout from '@/components/ui/SidePanelLayout'
import { Choice, SheetLabel } from '@/components/ui/Sheet'
import { GIFT_AMOUNTS, GIFT_MAX, GIFT_MIN, tidyEmail, validGiftAmount } from '@/lib/gift-cards'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import type { TreeClub } from '@/lib/club-tree'
import { usePlace } from '@/lib/use-place'

type When = 'now' | 'christmas' | 'day'

export default function GiftBuy({ clubs, initialClub, today, christmas, ownOff = null }: { clubs: TreeClub[]; initialClub: string; today: string; christmas: string | null; /** Your own club's name, when it isn't selling gift cards. */ ownOff?: string | null }) {
  const [club, setClub] = usePlace('club', initialClub)
  const [preset, setPreset] = usePlace<number | 'other'>('amount', 100)
  const [other, setOther] = usePlace('other', '')
  const [toName, setToName] = usePlace('name', '')
  const [toEmail, setToEmail] = usePlace('email', '')
  const [message, setMessage] = usePlace('message', '')
  const [when, setWhen] = usePlace<When>('when', christmas ? 'christmas' : 'now')
  const [day, setDay] = usePlace('day', '')
  const [busy, setBusy] = useState(false)

  const amount = preset === 'other' ? validGiftAmount(other) : preset
  const currency = currencyForVenueSlug(club)
  const yearOn = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`

  async function pay() {
    if (!club) return toast.error('Pick a club')
    if (amount === null) return toast.error(`Pick an amount from ${formatPrice(GIFT_MIN, currency).replace(/\.00$/, '')} to ${formatPrice(GIFT_MAX, currency).replace(/\.00$/, '')}`)
    if (!toName.trim()) return toast.error('Who is it for?')
    const email = tidyEmail(toEmail)
    if (email !== toEmail) setToEmail(email)
    if (!email) return toast.error('Add their email, so we can send it')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast.error('Check their email — it should look like name@hotmail.com')
    if (when === 'day' && !day) return toast.error('Pick the day it arrives')
    setBusy(true)
    const res = await fetch('/api/gift-cards', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ venueSlug: club, amount, toName, toEmail: email, message, when, sendOn: day }),
    }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (res?.ok && body.url) { window.location.href = body.url; return }
    toast.error(body.error ?? 'Could not open the payment. Please try again.')
    setBusy(false)
  }

  // Beside the form on a computer: the card as it will arrive, filling in as they go.
  const card = (
    <>
      <section className="hidden lg:block rounded-[20px] p-5" data-panel-free data-testid="gift-preview" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        <div className="text-[14px] font-bold mb-3" style={{ color: 'var(--text-primary)' }}>What {toName.trim() || 'they'} {toName.trim() ? 'gets' : 'get'}</div>
        <GiftCardFace amount={amount !== null ? formatPrice(amount, currency) : '–'} club={clubs.find(c => c.slug === club)?.name ?? 'the club'} />
        {message.trim() && <p className="text-[14px] mt-3 leading-snug break-words" style={{ color: 'var(--text-primary)' }}>“{message.trim()}”</p>}
      </section>
      <Link href="/wallet" data-testid="gift-got-code" className="rounded-[20px] px-4 flex items-center justify-between gap-3 text-[14.5px] font-extrabold" style={{ minHeight: 52, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
        <span>Got a code? <span style={{ color: 'var(--brand-primary-text)' }}>Add it in your wallet</span></span><span aria-hidden style={{ color: 'var(--brand-primary-text)' }}>›</span>
      </Link>
      <section className="hidden lg:flex flex-col rounded-[20px] p-5" data-testid="gift-how" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
        <div className="text-[14px] font-bold" style={{ color: 'var(--text-primary)' }}>How it works</div>
        <div className="flex-1 flex flex-col justify-evenly gap-4 mt-3">
          {([['mail', 'We email them the card', 'With your message on it.'], ['gift', 'They tap the button in the email', 'It goes straight into their wallet.'], ['racket', 'They book a court', 'It comes off the price by itself.']] as const).map(([icon, title, sub]) => (
            <div key={title} className="flex items-center gap-3.5">
              <span aria-hidden className="shrink-0 grid place-items-center rounded-[14px] text-white" style={{ width: 46, height: 46, background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }}><Glyph name={icon} size={21} /></span>
              <span className="min-w-0"><span className="block text-[14.5px] font-extrabold leading-tight" style={{ color: 'var(--text-primary)' }}>{title}</span><span className="block text-[13px] mt-1" style={{ color: 'var(--text-muted)' }}>{sub}</span></span>
            </div>
          ))}
        </div>
      </section>
    </>
  )

  return (
    <SidePanelLayout anchor="[data-testid=gift-buy-card]" panel={card}>
    <div className="rounded-[22px] p-5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }} data-testid="gift-buy-card" data-panel-end>
    <div data-testid="gift-buy">
      <SheetLabel>For which club</SheetLabel>
      <ClubPicker choices={clubs} current={club} onPick={setClub} className="mb-0" testId="gift-club" />
      {ownOff && (
        <p className="flex items-start gap-2 mt-2.5 text-[13px] leading-snug" data-testid="gift-own-off" style={{ color: 'var(--text-muted)' }}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="shrink-0 mt-px" aria-hidden><circle cx="12" cy="12" r="9.5" /><path d="M12 11v5.5M12 7.5v.01" /></svg>
          <span>Your club, {ownOff}, isn&apos;t selling gift cards right now. This card is for <b style={{ color: 'var(--text-primary)' }}>{clubs.find(c => c.slug === club)?.name ?? 'another club'}</b>.</span>
        </p>
      )}

      <SheetLabel>How much</SheetLabel>
      <div className="grid grid-cols-5 gap-1.5 [&>button]:!px-0 [&>button]:justify-center">
        {GIFT_AMOUNTS.map(a => <Choice lime key={a} on={preset === a} onClick={() => setPreset(a)} testId={`gift-amount-${a}`}>{formatPrice(a, currency).replace(/\.00$/, '')}</Choice>)}
        <Choice lime on={preset === 'other'} onClick={() => setPreset('other')} testId="gift-amount-other">Other</Choice>
      </div>
      {preset === 'other' && (
        <input className="input mt-2.5 max-w-[200px]" inputMode="numeric" placeholder={`${GIFT_MIN} to ${GIFT_MAX}`} value={other}
          onChange={e => setOther(e.target.value.replace(/[^\d]/g, '').slice(0, 4))} aria-label="Amount" data-testid="gift-amount-input" />
      )}

      <SheetLabel>Who it&apos;s for</SheetLabel>
      <div className="grid gap-2.5">
        <input className="input" placeholder="Their name" value={toName} onChange={e => setToName(e.target.value)} maxLength={60} aria-label="Their name" data-testid="gift-to-name" />
        <input className="input" type="email" placeholder="Their email" value={toEmail} onChange={e => setToEmail(e.target.value)} onBlur={() => setToEmail(tidyEmail(toEmail))} maxLength={200} aria-label="Their email" data-testid="gift-to-email" />
        <textarea className="input" rows={2} placeholder="A message (optional)" value={message} onChange={e => setMessage(e.target.value)} maxLength={300} aria-label="A message" data-testid="gift-message" />
      </div>

      <SheetLabel>When it arrives</SheetLabel>
      <div className="flex flex-wrap gap-2">
        <Choice lime on={when === 'now'} onClick={() => setWhen('now')} testId="gift-when-now">Now</Choice>
        {christmas && <Choice lime on={when === 'christmas'} onClick={() => setWhen('christmas')} testId="gift-when-christmas">Christmas morning</Choice>}
        <Choice lime on={when === 'day'} onClick={() => setWhen('day')} testId="gift-when-day">Pick a day</Choice>
      </div>
      {when === 'day' && (
        <input className="input mt-2.5 max-w-[220px]" type="date" min={today} max={yearOn} value={day} onChange={e => setDay(e.target.value)} aria-label="The day it arrives" data-testid="gift-day" />
      )}
      <p className="text-[12.5px] mt-2" style={{ color: 'var(--text-muted)' }}>
        {when === 'now' ? 'We email it as soon as you have paid.' : when === 'christmas' ? 'We email it on Christmas morning.' : 'We email it on the morning of that day.'} It lasts 3 years.
      </p>

      <div className="mt-6">
        <PayButton amount={amount !== null ? formatPrice(amount, currency) : null} onClick={pay} busy={busy} testId="gift-pay" />
      </div>
    </div>
    </div>
    </SidePanelLayout>
  )
}
