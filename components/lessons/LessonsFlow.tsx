'use client'
// Lessons for players: choose a coach, pick a time (the coach and a court both free), check and pay. A lesson is a
// booking with the coach on it, paid on the usual blue PAY button.
import { useStepBack } from '@/lib/use-step-back'
import { whyNot } from '@/lib/why'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import ClubPicker from '@/components/ui/ClubPicker'
import PayButton from '@/components/ui/PayButton'
import { SheetLabel } from '@/components/ui/Sheet'
import { fromPrice, initials, lengthsOf, lessonPrice, type Coach } from '@/lib/lessons'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { fmtClock } from '@/lib/clock'
import type { TreeClub } from '@/lib/club-tree'

const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const PICKED = { background: 'rgba(212,245,60,.16)', color: 'var(--text-primary)', border: '1.5px solid var(--lime-text)' } as const
const dayLabel = (d: string) => { const t = new Date(d + 'T12:00:00Z'); return { wd: t.toLocaleDateString('en-NZ', { weekday: 'short', timeZone: 'UTC' }), n: t.getUTCDate(), long: t.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) } }
const addDays = (d: string, n: number) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const endOf = (time: string, mins: number) => { const m = parseInt(time.slice(0, 2)) * 60 + parseInt(time.slice(3, 5)) + mins; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

export default function LessonsFlow({ clubs, club, clubName, coaches, today, currency, cancelLine }: {
  clubs: TreeClub[]; club: string; clubName: string; coaches: Coach[]; today: string; currency: CurrencyCode; cancelLine: string
}) {
  const router = useRouter()
  const [coach, setCoach] = useState<Coach | null>(null)
  const [mins, setMins] = useState<number>(60)
  const [date, setDate] = useState(today)
  const [times, setTimes] = useState<string[] | null>(null)
  const [time, setTime] = useState<string | null>(null)
  const [step, setStep] = useState<'list' | 'time' | 'pay'>('list')
  useStepBack(['list', 'time', 'pay'].indexOf(step), i => setStep((['list', 'time', 'pay'] as const)[i]))
  const [busy, setBusy] = useState(false)
  const money = (n: number) => formatPrice(n, currency)

  useEffect(() => {
    if (!coach || step === 'list') return
    let off = false
    setTimes(null); setTime(null)
    fetch(`/api/lessons/times?coach=${coach.id}&date=${date}&minutes=${mins}`).then(r => r.json()).then(b => { if (!off) setTimes(b.times ?? []) }).catch(() => { if (!off) setTimes([]) })
    return () => { off = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coach?.id, date, mins])

  const pick = (c: Coach) => { const ls = lengthsOf(c); setCoach(c); setMins(ls.includes(60) ? 60 : ls[0]); setDate(today); setStep('time') }
  const price = coach ? lessonPrice(coach, mins) : null

  async function pay() {
    if (!coach || !time || price === null) return
    setBusy(true)
    const res = await fetch('/api/lessons/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ coachId: coach.id, date, time, minutes: mins }) }).catch(() => null)
    const b = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { toast.error(b.error ?? 'Could not book the lesson.'); setBusy(false); if (res?.status === 409) setStep('time'); return }
    const co = await fetch('/api/create-checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId: b.bookingId, courtName: `Lesson with ${coach.name} — ${b.courtName}`, date: dayLabel(date).long, time: `${time} — ${endOf(time, mins)}` }) }).catch(() => null)
    const c = co ? await co.json().catch(() => ({})) : {}
    if (c.url) { window.location.href = c.url; return }
    // The coach and court are held for them, so they pay from My bookings rather than booking again.
    toast.error(`${c.error ?? 'The payment page didn’t open.'} Your lesson is held for you: tap Finish paying to try again.`, { duration: 8000 })
    router.push(`/mybookings?open=${b.bookingId}`)
  }

  if (step === 'list') return (
    <div data-testid="lessons-list">
      {clubs.length > 1 && <ClubPicker choices={clubs} current={club} hrefPrefix="/lessons?club=" className="mb-1" />}
      <SheetLabel>Private lessons at {clubName}</SheetLabel>
      {coaches.length === 0
        ? <p className="rounded-[18px] p-4 text-[14px]" style={{ ...card, color: 'var(--text-muted)' }} data-testid="lessons-none" data-panel-end>{clubName} hasn&apos;t added its coaches yet.</p>
        : <div className="grid gap-2.5">{coaches.map(c => (
          <button key={c.id} type="button" onClick={() => pick(c)} className="w-full rounded-[18px] p-3.5 flex items-center gap-3 text-left" style={card} data-testid="lesson-coach">
            <span className="shrink-0 w-12 h-12 rounded-full grid place-items-center text-[14px] font-black" style={{ background: '#d4f53c', color: '#17240a' }}>{initials(c.name)}</span>
            <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{c.name}</span>
              {c.focus && <span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{c.focus}</span>}</span>
            {fromPrice(c) !== null && <span className="shrink-0 text-right text-[12px]" style={{ color: 'var(--text-muted)' }}>from<br /><b className="text-[15px]" style={{ color: 'var(--text-primary)' }}>{money(fromPrice(c)!)}</b></span>}
          </button>
        ))}</div>}
    </div>
  )

  if (!coach) return null
  const coachCard = (
    <div className="rounded-[18px] p-3.5 flex items-center gap-3" style={card}>
      <span className="shrink-0 w-12 h-12 rounded-full grid place-items-center text-[14px] font-black" style={{ background: '#d4f53c', color: '#17240a' }}>{initials(coach.name)}</span>
      <span className="min-w-0 flex-1"><span className="block text-[16px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{coach.name}</span>{coach.focus && <span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{coach.focus}</span>}</span>
      <button type="button" onClick={() => setStep('list')} className="text-[12.5px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>Change</button>
    </div>
  )

  if (step === 'time') return (
    <div data-testid="lessons-time">
      {coachCard}
      <SheetLabel>How long</SheetLabel>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${lengthsOf(coach).length}, minmax(0, 1fr))` }}>
        {lengthsOf(coach).map(m => <button key={m} type="button" onClick={() => setMins(m)} aria-pressed={mins === m} data-testid={`lesson-length-${m}`}
          className="rounded-full py-2.5 text-[13.5px] font-extrabold" style={mins === m ? PICKED : { border: '1.5px solid var(--border)', color: 'var(--text-primary)' }}>{m} min · {money(lessonPrice(coach, m)!)}</button>)}
      </div>
      <SheetLabel>When</SheetLabel>
      <div className="flex gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
        {Array.from({ length: 14 }, (_, i) => addDays(today, i)).map(d => { const l = dayLabel(d); return (
          <button key={d} type="button" onClick={() => setDate(d)} aria-pressed={date === d} data-testid="lesson-day"
            className="shrink-0 w-[54px] rounded-[14px] py-2 text-center" style={date === d ? PICKED : { ...card }}>
            <span className="block text-[11px] font-bold" style={{ opacity: 0.75 }}>{l.wd}</span><b className="text-[17px]">{l.n}</b></button>) })}
      </div>
      <SheetLabel>{coach.name.split(' ')[0]} is free</SheetLabel>
      {times === null ? <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>Finding times…</p>
        : times.length === 0 ? <p className="rounded-[16px] p-3.5 text-[13.5px]" style={{ ...card, color: 'var(--text-muted)' }} data-testid="lesson-no-times">No free times that day. Try another day.</p>
        : <div className="grid grid-cols-3 gap-2">{times.map(t => (
          <button key={t} type="button" onClick={() => setTime(t)} aria-pressed={time === t} data-testid="lesson-time"
            className="rounded-[14px] py-3 text-[14.5px] font-extrabold" style={time === t ? PICKED : { ...card, color: 'var(--text-primary)' }}>{fmtClock(t)}</button>))}</div>}
      <p className="text-[12.5px] mt-2.5" style={{ color: 'var(--text-subtle)' }}>Only times when {coach.name.split(' ')[0]} and a court are both free. We book the court for you.</p>
      <button type="button" {...whyNot(!time && 'Pick a time first', () => setStep('pay'))} className="btn-main btn-main-lime rounded-full mt-5" data-testid="lesson-continue">Continue</button>
    </div>
  )

  return (
    <div data-testid="lessons-pay">
      <div className="rounded-[22px] p-4 flex items-center gap-3.5 text-white" style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }}>
        <span className="shrink-0 w-14 h-14 rounded-full grid place-items-center text-[17px] font-black" style={{ background: '#d4f53c', color: '#17240a' }}>{initials(coach.name)}</span>
        <span className="min-w-0"><span className="block text-[12.5px] font-extrabold" style={{ color: '#cfdcff' }}>Private lesson · {dayLabel(date).long}</span>
          <span className="block leading-none mt-1" style={{ fontFamily: 'var(--font-display), Manrope, sans-serif', fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em' }}>{time ? fmtClock(time) : ''}</span>
          <span className="block text-[13px] font-bold mt-1" style={{ color: '#cfdcff' }}>with {coach.name} · {mins} min</span></span>
      </div>
      <div className="rounded-[18px] px-4 py-1.5 mt-3.5" style={card}>
        {[['Club', clubName], ['Court', 'Booked for you when you pay'], ['Length', `${mins} min`]].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 py-2.5 text-[14px]" style={{ borderBottom: '1px solid var(--border)' }}><span className="font-semibold" style={{ color: 'var(--label-blue)' }}>{k}</span><span className="font-semibold text-right" style={{ color: 'var(--text-primary)' }}>{v}</span></div>
        ))}
        <div className="flex justify-between items-baseline py-3"><span className="font-bold" style={{ color: 'var(--text-primary)' }}>Total</span><span className="text-[22px] price-figure" style={{ color: 'var(--brand-primary-text)' }} data-testid="lesson-total">{formatPrice(price ?? 0, currency)}</span></div>
      </div>
      <p className="text-[12.5px] mt-3 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{cancelLine} If the coach can&apos;t make it, you&apos;re refunded in full.</p>
      <div className="mt-4"><PayButton amount={formatPrice(price ?? 0, currency)} onClick={pay} busy={busy} testId="lesson-pay" /></div>
      <button type="button" onClick={() => setStep('time')} className="w-full text-center text-[13px] font-bold mt-3" style={{ color: 'var(--brand-primary-text)' }}>Change the time</button>
    </div>
  )
}
