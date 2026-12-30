'use client'

import { dayText, feeText } from '@/lib/fee-changes'
import { useCallback, useEffect, useState } from 'react'
import { BlueCard, FigureRow, LinkRow, Note, Rows, Section } from '@/components/ui/PageParts'
import { BlueLine, GreyButton, LimeButton, OpenRow, Panel, Tick } from '@/components/admin/PanelParts'
import toast from 'react-hot-toast'
import { formatPrice, type CurrencyCode } from '@/lib/currency'


type Money = { availableCents: number; pendingCents: number; onItsWayCents: number; nextPayoutDate: number | null; recent: { id: string; amountCents: number; date: number; status: string }[] }
type Status = {
  on: boolean; supported: boolean; country: string | null; currency: CurrencyCode
  state: 'not_started' | 'needs_info' | 'checking' | 'ready'
  due: string[]; fee: { percent: number; fixed: number }; live?: boolean; money?: Money
  feeWaiting?: { to: { percent: number; fixed: number }; startsOn: string } | null
  feeHistory?: { from: { percent: number; fixed: number }; to: { percent: number; fixed: number }; startsOn: string; started: boolean }[]
}

const day = (unix: number) => new Date(unix * 1000).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' })

// "Get paid directly": the club connects its own Stripe account from here, then sees how
// payouts are going. Everything about the account itself lives with Stripe.
export default function ClubPayouts({ venueSlug, returning }: { venueSlug: string; returning: 'return' | 'refresh' | null }) {
  const [s, setS] = useState<Status | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/club/payouts?venueSlug=${encodeURIComponent(venueSlug)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('bad')
      setS(await res.json()); setFailed(false)
    } catch { setFailed(true) }
  }, [venueSlug])
  useEffect(() => { void load() }, [load])
  useEffect(() => { if (returning === 'return') toast('Welcome back. Checking with Stripe…') }, [returning])

  const connect = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/club/payouts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.url) { toast.error((data.error ?? 'Could not start Stripe. Please try again.') + (data.detail ? ` [${data.detail}]` : ''), { duration: 12000 }); setBusy(false); return }
      window.location.href = data.url
    } catch { toast.error('Could not reach Stripe. Check your connection and try again.'); setBusy(false) }
  }

  // The blue card says where things stand; what to do about it sits under it.
  const shell = (now: string, note: React.ReactNode, children?: React.ReactNode) => (
    <Panel testId="club-payouts" id="payouts">
      <BlueCard><BlueLine small="Card payments to your bank" big={<span data-testid="payouts-pill">{now}</span>} note={note} /></BlueCard>
      {children}
    </Panel>
  )
  const Btn = ({ children }: { children: React.ReactNode }) => <div className="mt-3"><LimeButton onClick={() => void connect()} disabled={busy} testId="connect-stripe">{busy ? 'Opening Stripe…' : children}</LimeButton></div>

  if (failed && !s) return <Panel testId="club-payouts" id="payouts"><Note>We couldn&apos;t load your payout details just now. Refresh the page to try again.</Note></Panel>
  if (!s) return <Panel testId="club-payouts" id="payouts"><Note>Loading…</Note></Panel>

  const price = (cents: number) => formatPrice(cents / 100, s.currency)

  if (!s.supported) return shell('Not available yet', <>We can&apos;t pay clubs in {s.country ?? 'your country'} directly yet. Players pay exactly as they do today, and we&apos;ll tell you the moment it changes.</>)
  if (!s.on) return shell('Coming soon', <>Players&apos; card payments will go straight into your club&apos;s own Stripe account. We&apos;ll tell you when you can connect.</>)

  if (s.state === 'not_started') return shell('Not connected', 'About 5 minutes: business details and a bank account', <>
    <Btn>Connect with Stripe</Btn>
    <div className="mt-4"><Rows>
      <Tick>Players&apos; payments go straight to your club&apos;s own Stripe account</Tick>
      <Tick>Paid out to your bank automatically, no waiting on us</Tick>
      <Tick>Bookings stay open to players while you set it up</Tick>
    </Rows></div>
    <Note>Opens Stripe&apos;s short form, then brings you back here. PadelTech never sees your bank details.</Note>
  </>)

  if (s.state === 'needs_info') return shell('Almost there', <>{returning === 'refresh' ? 'That Stripe page timed out. ' : ''}Stripe needs a few more things before it can pay you</>, <>
    <Section title="Still to do"><Rows testId="due-list">{(s.due.length ? s.due : ['Your business details and bank account']).map(d => <div key={d} className="flex items-center px-4 py-2.5 text-[14.5px] font-bold" style={{ minHeight: 48, color: 'var(--text-primary)' }}>{d}</div>)}</Rows></Section>
    <Btn>Continue on Stripe</Btn>
    <Note>Until this is done, card payments for your club still work and go to PadelTech&apos;s account as before.</Note>
  </>)

  if (s.state === 'checking') return shell('Stripe is checking', <>You&apos;re all done on your side. It usually takes a few minutes, occasionally a day.</>, <div className="mt-3"><GreyButton onClick={() => void load()}>Check again</GreyButton></div>)

  const m = s.money
  return shell('Connected', 'Players’ payments go straight to your Stripe account', (
    <div data-testid="payouts-ready">
      {m ? (<>
        <Section title="Your money"><Rows>
          <FigureRow label="On its way to your bank" value={price(m.onItsWayCents + m.pendingCents)} />
          <FigureRow label="Next payout" value={m.nextPayoutDate ? day(m.nextPayoutDate) : '–'} />
          <FigureRow label="Ready to pay out" value={price(m.availableCents)} />
        </Rows></Section>
        {m.recent.length > 0 && <Section title="Latest payouts"><Rows>{m.recent.map(p => <FigureRow key={p.id} label={day(p.date)} sub={p.status === 'paid' ? 'Paid' : p.status === 'failed' ? 'Failed' : 'On its way'} value={price(p.amountCents)} />)}</Rows></Section>}
      </>) : <Note>Your club is paid directly. Your balance couldn&apos;t be loaded just now.</Note>}
      <Section title="PadelTech’s fee">
        <Rows>
          <FigureRow testId="fee-line" label={`${s.fee.percent}%${s.fee.fixed > 0 ? ` plus ${formatPrice(s.fee.fixed, s.currency)}` : ''} of each payment`} sub="Taken automatically. Stripe’s card fee comes out too" value="" />
          <LinkRow href={`/admin/fees?venue=${encodeURIComponent(venueSlug)}`} title="Monthly fee statement" testId="fee-statement-link" />
        </Rows>
        {s.feeWaiting && (
          <p className="text-[13px] mt-2 rounded-[14px] px-4 py-3" data-testid="fee-waiting-owner" style={{ background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)', color: 'var(--text-primary)' }}>
            From <b>{dayText(s.feeWaiting.startsOn)}</b>, PadelTech&apos;s fee becomes <b>{feeText(s.feeWaiting.to, s.currency === 'zar' ? 'R' : '$')}</b>. Payments before then keep today&apos;s fee.
          </p>
        )}
        {(s.feeHistory ?? []).length > 0 && (
          <details className="mt-2 px-1" data-testid="fee-history-owner">
            <summary className="text-[13px] font-bold cursor-pointer" style={{ color: 'var(--text-muted)' }}>Fee history</summary>
            {(s.feeHistory ?? []).map((h, i) => (
              <div key={i} className="flex justify-between gap-3 py-1.5 text-[13px]" style={{ borderTop: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                <span>{feeText(h.from)} → {feeText(h.to)}</span><span style={{ color: 'var(--text-muted)' }}>{h.started ? 'from' : 'starts'} {dayText(h.startsOn)}</span>
              </div>
            ))}
          </details>
        )}
      </Section>
      <div className="mt-4"><Rows><OpenRow href="https://dashboard.stripe.com" title="Open Stripe dashboard" /></Rows></div>
    </div>
  ))
}
