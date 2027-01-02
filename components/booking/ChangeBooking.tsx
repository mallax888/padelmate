'use client'
// A player changes their booking: pick a day, tap a court beside a time, and see what it costs or gives back before
// anything happens. The same list the club uses to move a game.
import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import Sheet from '@/components/ui/Sheet'
import PayButton from '@/components/ui/PayButton'
import MoneyBack, { type MoneyTo } from '@/components/wallet/MoneyBack'
import { CourtTiles, DayPills, plusDays, shortDay } from '@/components/booking/CourtList'
import { fromMinutes, toMinutes } from '@/lib/venue-hours'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { changeWords, shortMoney } from '@/lib/wallet'
import { giftToApply } from '@/lib/gift-cards'
import { nearDays, takeTimes } from '@/lib/change-times'

type Row = { start: string; courts: { id: string; cents: number }[] }
type Times = { rows: Row[]; /** Some times left out: their hired rackets are taken then. */ gearShort?: boolean }
type Info = { now: { date: string; start: string; courtId: string }; minutes: number; courts: { id: string; name: string; type: string | null }[]; paid: boolean; walletCents: number }
export type Changed = { date: string; start: string; end: string; court: { id: string; name: string; type: string | null } }
const MUTED = { color: 'var(--text-muted)' } as const

export default function ChangeBooking({ bookingId, venueName, currency, today, startDate, windowDays, onClose, onChanged, onReady, rain = false }: {
  bookingId: string; venueName: string; currency: CurrencyCode; today: string; startDate: string; windowDays: number; onClose: () => void; onChanged: (to: Changed) => void
  /** It's on the screen: nothing shows until its times are in, so it comes up once, complete. */ onReady?: () => void
  // Moving because rain is likely: allowed whatever the notice, on the same court, and the price stays as it was. (Moving
  // indoors is its own choice on that page.)
  rain?: boolean
}) {
  const last = plusDays(today, windowDays), first = startDate > today ? startDate : today
  const near = nearDays(today, startDate, windowDays)
  const [date, setDate] = useState(first), [info, setInfo] = useState<Info | null>(null), [days, setDays] = useState<Record<string, Times>>({}), [failed, setFailed] = useState<string | null>(null), [tries, setTries] = useState(0)
  const day = info && days[date] ? { ...info, ...days[date] } : null
  const asked = useRef(new Set<string>()), card = useRef<Promise<number | null> | null>(null), [cardCents, setCardCents] = useState(0)
  const [picked, setPicked] = useState<{ start: string; court: string; cents: number } | null>(null), [early, setEarly] = useState(false), [step, setStep] = useState<'pick' | 'money'>('pick')
  const [to, setTo] = useState<MoneyTo>('wallet'), [useWallet, setUseWallet] = useState(true), [busy, setBusy] = useState(false)
  const money = (n: number) => shortMoney(formatPrice(n, currency))
  const shown = !!info || !!failed, tall = useRef(0)
  useEffect(() => { if (shown) onReady?.() }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps

  // The days on the buttons come together the first time, so tapping one shows its times at once; any other day is
  // fetched when it's picked. Every day is kept until something changes.
  const load = useCallback(async (which: string[]) => {
    which.forEach(d => asked.current.add(d))
    const d = await takeTimes(bookingId, which)
    if (!d?.ok || !d.days) { which.forEach(x => asked.current.delete(x)); setFailed(d ? d.error ?? 'Could not load the times.' : 'Could not load the times. Check your connection.'); return }
    const mine = d.now.courtId as string, { days: got, ok: _ok, ...rest } = d
    setInfo(rain ? { ...rest, courts: rest.courts.filter((c: any) => c.id === mine) } : rest)
    setDays(was => ({ ...was, ...(rain ? Object.fromEntries(Object.entries(got as Record<string, Times>).map(([k, v]) => [k, { ...v, rows: v.rows.map(x => ({ ...x, courts: x.courts.filter(c => c.id === mine).map(c => ({ ...c, cents: 0 })) })) }])) : got) }))
  }, [bookingId, rain])
  useEffect(() => {
    setPicked(null); setEarly(false); setFailed(null)
    if (!asked.current.has(date)) void load(asked.current.size === 0 && near.includes(date) ? near : [date])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, tries, load])
  const again = () => { asked.current.clear(); setDays({}); setTries(n => n + 1) }
  // How much could go back to their card comes from the card company, so it's asked for on its own while they choose.
  const askCard = useCallback(() => (card.current ??= fetch(`/api/reschedule-booking?bookingId=${bookingId}&part=money`).then(async r => { const n = r.ok ? Number((await r.json()).cardCents) : NaN; if (!Number.isFinite(n)) throw new Error('no answer'); setCardCents(n); return n }).catch(() => { card.current = null; return null })), [bookingId])
  useEffect(() => { if (info?.paid && !rain) void askCard() }, [info?.paid, rain, askCard])

  const rows = (day?.rows ?? []).filter(r => r.courts.length > 0), old = day?.now.start ?? '00:00'
  const later = rows.filter(r => r.start >= old), sooner = rows.length - later.length, show = early || later.length === 0 ? rows : later
  const court = (id: string) => info?.courts.find(c => c.id === id)?.name ?? 'Court'
  const label = picked ? `${date === day?.now.date ? '' : `${shortDay(date)}, `}${court(picked.court)}, ${fmtClock(picked.start)}` : ''
  // Courts can have their own prices: one line when they all cost the same, the range when they don't.
  const words = (r: Row) => { const all = r.courts.map(c => c.cents), lo = Math.min(...all), hi = Math.max(...all); return lo === hi ? { cents: lo, text: changeWords(lo, money) } : { cents: lo, text: picked?.start === r.start ? changeWords(picked.cents, money) : `${changeWords(lo, money)}, or ${changeWords(hi, money).toLowerCase()}` } }

  const cents = picked?.cents ?? 0, fromWallet = cents > 0 && useWallet ? giftToApply(day?.walletCents ?? 0, cents) : 0, byCard = cents - fromWallet
  const choose = cents < 0 && cardCents > 0

  async function go(moneyTo: MoneyTo = to) {
    if (!picked) return
    setBusy(true)
    const res = await fetch('/api/reschedule-booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bookingId, newDate: date, newStartTime: picked.start, newCourtId: picked.court, agreedCents: cents, moneyTo, useWallet, ...(rain ? { rain: true } : {}) }) }).catch(() => null)
    const d = res ? await res.json().catch(() => ({})) : {}
    if (d.url) { window.location.href = d.url; return }
    setBusy(false)
    if (!res?.ok) {
      toast.error(d.error ?? 'Could not change the booking. Check your connection and try again.', { duration: 6000 })
      if (res?.status === 409) { setStep('pick'); again() } // taken, or the price moved: show it as it is now
      return
    }
    const back = Number(d.backCents) || 0
    toast.success(<span data-testid="changed-toast"><b>Changed to {label}.</b>{back > 0 ? ` ${money(back / 100)} is ${d.backTo === 'card' ? 'on its way back to your card' : d.backTo === 'both' ? 'on its way back to your card and your Padel Wallet' : 'in your Padel Wallet'}.` : ''}</span>, { duration: 6000 })
    if (d.refundFailed) toast.error('The money back could not be sent to your card automatically. Please get in touch and we will sort it out.', { duration: 9000 })
    const c = day!.courts.find(x => x.id === picked.court)!
    onChanged({ date, start: picked.start, end: fromMinutes(toMinutes(picked.start) + day!.minutes), court: c })
  }

  // Cheaper: where the money goes is only a question when some of it was paid by card.
  async function next() {
    if (!picked) return
    if (picked.cents > 0) return setStep('money')
    if (picked.cents === 0) return void go('wallet')
    setBusy(true); const n = await askCard(); setBusy(false)
    if (n === null) toast.error('Could not check your payment. Check your connection and try again.')
    else if (n > 0) setStep('money')
    else void go('wallet')
  }

  if (step === 'money' && picked) return (
    <Sheet title={choose ? `Where should ${money(-cents / 100)} go?` : `Pay the ${money(cents / 100)} difference`} sub={`${label} is ${choose ? `${money(-cents / 100)} cheaper` : `${money(cents / 100)} more than you paid`}.`}
      onClose={onClose} onCancel={() => setStep('pick')} cancelText="Back" busy={busy} testId="change-money" {...(choose ? { action: 'Change booking', onAction: () => void go() } : {})}>
      {choose
        ? <MoneyBack to={to} onPick={setTo} club={venueName} partCard={cardCents < -cents ? money(cardCents / 100) : null} />
        : <>
            {(day?.walletCents ?? 0) > 0 && giftToApply(day!.walletCents, cents) > 0 && (
              <button type="button" role="switch" aria-checked={useWallet} onClick={() => setUseWallet(u => !u)} data-testid="change-wallet" className="w-full flex items-center justify-between gap-3 text-left rounded-[16px] p-4 mt-4" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border)' }}>
                <span><span className="block text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>Use my Padel Wallet</span><span className="block text-[12.5px] mt-0.5" style={MUTED}>{money(day!.walletCents / 100)} to spend{fromWallet > 0 && byCard > 0 ? ` · ${money(byCard / 100)} left to pay` : ''}</span></span>
                <span aria-hidden className="relative shrink-0 rounded-full" style={{ width: 46, height: 28, background: useWallet ? '#d4f53c' : 'var(--bg-base)', border: '1px solid var(--border)' }}><span className="absolute rounded-full" style={{ width: 20, height: 20, top: 3, left: useWallet ? 21 : 3, background: useWallet ? '#17240a' : 'var(--text-muted)' }} /></span>
              </button>
            )}
            <div className="mt-4">{byCard > 0
              ? <PayButton amount={formatPrice(byCard / 100, currency)} onClick={() => void go()} busy={busy} testId="change-pay" />
              : <button type="button" onClick={() => void go()} disabled={busy} className="btn-main btn-main-lime disabled:opacity-60" style={{ borderRadius: 16, minHeight: 60, fontSize: 17 }} data-testid="change-pay-wallet">{busy ? 'Changing…' : 'Change it, paid from my wallet'}</button>}</div>
            <p className="text-[12.5px] mt-3 text-center" style={MUTED}>Your booking stays where it is until this is paid.</p>
          </>}
    </Sheet>
  )

  if (!shown) return null
  return (
    <Sheet title="Tap a court to move it" sub={info ? `Now ${court(info.now.courtId)}, ${shortDay(info.now.date)}, ${fmtClockRange(info.now.start, fromMinutes(toMinutes(info.now.start) + info.minutes))}` : venueName} onClose={onClose} testId="change-booking" busy={busy}
      action={busy ? 'Changing…' : picked ? label : 'Change'} disabled={!picked} why={!picked && 'Tap a free court first'}
      onAction={() => void next()}>
      <DayPills near={near} date={date} min={today} max={last} onPick={setDate} testId="change-day" />
      {failed ? <div className="mt-5"><p className="text-[13.5px]" style={MUTED}>{failed}</p><button type="button" onClick={again} className="text-[13px] font-extrabold" style={{ minHeight: 40, color: 'var(--label-blue)' }}>Try again</button></div>
        : !day ? <p className="text-[13.5px] mt-5" style={{ ...MUTED, minHeight: tall.current || undefined }}>Finding free courts…</p> /* as tall as the day before it, so the pop-up doesn't shrink and grow */
        : rows.length === 0 ? <p className="text-[13.5px] mt-5" style={MUTED}>{day.gearShort ? 'The rackets you hired are taken at every free time that day.' : `No court is free for ${day.minutes} minutes that day.`} Try another day.</p> : (
        <div className="mt-4" data-testid="change-list" ref={e => { if (e) tall.current = Math.max(0, e.offsetHeight - 4) }}>
          {day.gearShort && <p className="text-[13px] pb-2" style={MUTED} data-testid="change-gear">You hired rackets, so only times when they&apos;re free are shown.</p>}
          {!early && later.length > 0 && sooner > 0 && <button type="button" onClick={() => setEarly(true)} className="text-[13px] font-extrabold" style={{ minHeight: 40, color: 'var(--label-blue)' }}>Earlier times ›</button>}
          <div className="flex justify-between text-[13px] font-bold pb-1.5" style={MUTED}><span>Start</span><span>Free courts</span></div>
          {show.map(r => {
            const w = words(r)
            return (
              <div key={r.start} className="flex items-center gap-2 py-2" style={{ borderTop: '1px solid var(--border)' }} data-testid="change-row" data-start={r.start}>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{fmtClock(r.start)}</span>
                  <span className="block text-[11.5px] font-bold leading-tight" data-testid="change-price" style={{ color: w.cents < 0 ? 'var(--go-text)' : w.cents > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{day.paid && !rain ? w.text : ''}</span>
                </span>
                <CourtTiles courts={day.courts} at={fmtClock(r.start)} free={r.courts.map(c => c.id)} picked={picked?.start === r.start ? picked.court : null} testId="change-court" onPick={id => setPicked({ start: r.start, court: id, cents: r.courts.find(c => c.id === id)!.cents })} />
              </div>
            )
          })}
        </div>
      )}
    </Sheet>
  )
}
