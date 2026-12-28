'use client'
import Link from 'next/link'
import { useState } from 'react'
import ClubShell, { clubCard } from '@/components/club/ClubShell'
import { calculate, LIMITS } from '@/lib/club-calculator'
import { DEFAULT_FEE_PERCENT } from '@/lib/connect-rules'

// The new club calculator (sliders): the answer changes as the owner moves them. Nothing is saved or sent.
const nzd = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-NZ')}`

function Slider({ id, label, value, show, min, max, step = 1, onChange }: { id: string; label: string; value: number; show: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <label className="block rounded-[14px] px-3.5 py-3" style={{ background: 'var(--bg-raised)' }} htmlFor={id}>
      <span className="flex items-baseline justify-between gap-3 text-[13px] font-bold">
        <span style={{ color: 'var(--text-muted)' }}>{label}</span>
        <span className="whitespace-nowrap" style={{ color: 'var(--text-primary)' }} data-testid={`${id}-value`}>{show}</span>
      </span>
      <input id={id} data-testid={id} type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))}
        className="w-full mt-2.5" style={{ accentColor: '#d4f53c', height: 28 }} aria-valuetext={show} />
    </label>
  )
}

export default function ClubCalculator() {
  const [v, setV] = useState({ courts: 4, offPeak: 60, peak: 80, hoursPerDay: 15, busyPct: 35, extraPct: 10 })
  const set = (k: keyof typeof v) => (n: number) => setV(p => ({ ...p, [k]: n }))
  const r = calculate(v)
  const ahead = r.extraAfterFee >= 0
  const line = (label: string, value: string, id: string, strong?: boolean) => (
    <div className="flex items-baseline justify-between gap-3 py-1.5" style={strong ? { borderTop: '1px solid var(--border)', marginTop: 4, paddingTop: 8 } : undefined} data-testid={id}>
      <span className="text-[13.5px]" style={{ color: strong ? 'var(--text-primary)' : 'var(--text-muted)' }}>{label}</span>
      <b className="text-[14px] whitespace-nowrap" style={{ color: strong ? 'var(--lime-text)' : 'var(--text-primary)' }}>{value}</b>
    </div>
  )
  return (
    <ClubShell wide="xl" back={{ href: '/', label: 'Back' }}>
      <div className="rounded-[22px] p-4 sm:p-6" style={clubCard} data-testid="club-calculator">
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--text-subtle)' }}>For club owners</div>
        <h1 className="text-[22px] sm:text-[26px] font-black mt-1 leading-tight" style={{ color: 'var(--text-primary)' }}>What could PadelTech earn your club?</h1>
        <p className="text-[13.5px] mt-1" style={{ color: 'var(--text-muted)' }}>Move the sliders. Nothing is saved or sent.</p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
          <div className="flex flex-col gap-2.5">
            <Slider id="calc-courts" label="Courts" value={v.courts} show={String(v.courts)} min={LIMITS.courts[0]} max={LIMITS.courts[1]} onChange={set('courts')} />
            <Slider id="calc-offpeak" label="Off-peak price an hour" value={v.offPeak} show={`$${v.offPeak}`} min={LIMITS.price[0]} max={LIMITS.price[1]} step={5} onChange={set('offPeak')} />
            <Slider id="calc-peak" label="Peak price an hour (evenings, weekends)" value={v.peak} show={`$${v.peak}`} min={LIMITS.price[0]} max={LIMITS.price[1]} step={5} onChange={set('peak')} />
            <Slider id="calc-hours" label="Open hours a day" value={v.hoursPerDay} show={`${v.hoursPerDay}h`} min={LIMITS.hours[0]} max={LIMITS.hours[1]} onChange={set('hoursPerDay')} />
            <Slider id="calc-busy" label="How busy are you now?" value={v.busyPct} show={`${v.busyPct}% of hours booked`} min={LIMITS.busy[0]} max={LIMITS.busy[1]} onChange={set('busyPct')} />
            <Slider id="calc-extra" label="How much fuller with PadelTech?" value={v.extraPct} show={`+${v.extraPct}% of hours`} min={LIMITS.extra[0]} max={LIMITS.extra[1]} onChange={set('extraPct')} />
          </div>

          <div>
            <div className="rounded-[20px] p-5" style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#fff' }} data-testid="calc-answer">
              <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: '#d6e4ff' }}>{ahead ? "Extra for your club, after PadelTech's fee" : "With no extra bookings, PadelTech's fee costs"}</div>
              <div className="text-[38px] sm:text-[44px] font-black leading-none mt-2" style={{ letterSpacing: '-0.03em' }} data-testid="calc-extra-month">{ahead ? '+' : ''}{nzd(r.extraAfterFee)} <span className="text-[15px] font-bold" style={{ color: '#d6e4ff' }}>a month</span></div>
              <div className="text-[14px] font-bold mt-2" style={{ color: '#d6e4ff' }} data-testid="calc-extra-year">{ahead ? `About ${nzd(r.extraYear)} more a year` : `${nzd(-r.extraYear)} a year. Move "How much fuller" to see where it pays off.`}</div>
            </div>
            <div className="rounded-[16px] px-4 py-3 mt-2.5" style={{ background: 'var(--bg-raised)' }}>
              {line(`You take now (${r.nowPct}% of ${r.courtHours.toLocaleString('en-NZ')} court-hours)`, nzd(r.takeNow), 'calc-now')}
              {line(`With PadelTech (${r.withPct}% booked)`, nzd(r.takeWith), 'calc-with')}
              {line(`PadelTech's fee (${DEFAULT_FEE_PERCENT}%)`, nzd(-r.fee), 'calc-fee')}
              {line('You keep, each month', nzd(r.keep), 'calc-keep', true)}
            </div>
            <p className="text-[11.5px] mt-2.5 leading-snug" style={{ color: 'var(--text-subtle)' }} data-testid="calc-note">
              A guide, not a promise. It uses an average of ${r.avgPrice.toFixed(2)} an hour ({Math.round(r.peakShare * 100)}% of open hours are peak: weekday evenings 5–9pm and weekends) and {Math.round(365 / 12 * 10) / 10} days a month. Card fees from Stripe are on top. No monthly fee: PadelTech only earns when you do.
            </p>
            <Link href="/club" data-testid="calc-start" className="mt-4 flex items-center justify-center rounded-full text-[15px] font-extrabold" style={{ minHeight: 48, background: '#d4f53c', color: '#17240a' }}>Bring my club</Link>
          </div>
        </div>
      </div>
    </ClubShell>
  )
}
