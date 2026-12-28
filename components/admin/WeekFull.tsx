'use client'
// The Board's Week view at a glance: how full the week is, each court and day as Full or a bar showing the gaps, and,
// when the week is nearly full, the times still open with a button to offer them to players.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { hoursText, type WeekCell, type WeekSummary } from '@/lib/week-full'
import { fmtClockRange } from '@/lib/clock'
import { fromMinutes } from '@/lib/venue-hours'
import { HERO_BG } from '@/components/ui/PageHero'
import { StatusDot } from '@/components/ui/Icons'
import { FillAllSheet } from '@/components/admin/MoneyDemand'

export const FULL_BG = '#2f6fd6'
const short = (min: number) => `${Math.round(min / 6) / 10}h`
const Tick = ({ size = 15 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#d4f53c" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>

export function WeekHero({ s, waiting }: { s: WeekSummary; waiting: number }) {
  const R = 32, C = 2 * Math.PI * R
  return (
    <section className="rounded-[22px] px-4 py-4 sm:px-5 flex flex-wrap items-center gap-x-4 gap-y-3" style={{ background: HERO_BG, color: '#ffffff', boxShadow: 'var(--shadow-float)' }} data-testid="week-hero">
      <svg viewBox="0 0 76 76" className="shrink-0 w-[62px] h-[62px] sm:w-[76px] sm:h-[76px]" role="img" aria-label={`${s.pct}% booked`}>
        <circle cx="38" cy="38" r={R} fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="9" />
        {s.pct > 0 && <circle cx="38" cy="38" r={R} fill="none" stroke="#d4f53c" strokeWidth="9" strokeLinecap="round" strokeDasharray={C.toFixed(1)} strokeDashoffset={(C * (1 - s.pct / 100)).toFixed(1)} transform="rotate(-90 38 38)" />}
        <text x="38" y="44" textAnchor="middle" fontSize={s.pct === 100 ? 16 : 18} fontWeight="900" fill="#ffffff">{s.pct}%</text>
      </svg>
      <div className="min-w-0 flex-1">
        <div className="text-[22px] sm:text-[26px] font-black leading-tight" style={{ letterSpacing: '-0.02em' }}>{s.title}<span style={{ color: '#d4f53c' }}>.</span></div>
        <div className="text-[12.5px] sm:text-[14px] mt-1" style={{ color: '#d6e4ff' }}>{s.line}</div>
      </div>
      {waiting > 0 && (
        <div className="flex items-center gap-2.5 rounded-[16px] px-3.5 py-2 w-full sm:w-auto" style={{ background: 'rgba(255,255,255,.14)' }} data-testid="week-waiting">
          <b className="text-[21px] sm:text-[25px] font-black" style={{ color: '#d4f53c' }}>{waiting}</b><span className="text-[12.5px] leading-tight" style={{ color: '#d6e4ff' }}>waiting for a court</span>
        </div>
      )}
    </section>
  )
}

// One court on one day. Tapping it opens that day.
export function WeekTile({ c, name, past, compact, onOpen }: { c: WeekCell; name: string; past: boolean; compact?: boolean; onOpen: () => void }) {
  const games = `${c.games} ${c.games === 1 ? 'game' : 'games'}`, flat = c.state === 'closed' || c.state === 'blocked'
  const says = c.state === 'full' ? 'full' : flat ? c.state : c.openMin > 0 ? `${hoursText(c.openMin)} open` : games
  return (
    <button type="button" onClick={onOpen} aria-label={`${name}: ${says}${says === games || flat ? '' : `, ${games}`}. Open the day`} data-testid="week-tile" data-state={c.state} data-open={c.openMin}
      className={`w-full flex flex-col justify-center ${compact ? 'gap-1.5 px-1.5 rounded-[12px]' : 'gap-2 px-2.5 rounded-[14px]'}`}
      style={{ height: compact ? 46 : 68, opacity: past ? 0.55 : 1, ...(c.state === 'full' ? { background: FULL_BG, color: '#ffffff' } : { background: 'var(--bg-base)', color: 'var(--text-primary)', border: '1px solid var(--border)' }) }}>
      {c.state === 'full' ? (
        <>
          <span className={`flex items-center justify-center gap-1 font-extrabold ${compact ? 'text-[12px]' : 'text-[13.5px]'}`}><Tick size={compact ? 13 : 16} />Full</span>
          {!compact && c.unpaid > 0 && <span className="self-center flex items-center gap-1.5 text-[11.5px] font-extrabold"><span aria-hidden className="rounded-full" style={{ width: 8, height: 8, background: '#F28C38' }} />{c.unpaid} to pay</span>}
        </>
      ) : flat ? <span className="text-center text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>{c.state === 'closed' ? 'Closed' : 'Blocked'}</span> : (
        <>
          <span className="flex w-full gap-[2px]" aria-hidden>
            {c.parts.map((p, k) => <span key={k} className="rounded-[3px]" style={{ flex: `${p.to - p.from} 1 0`, minWidth: 3, height: compact ? 7 : 9, ...(p.kind === 'booked' ? { background: FULL_BG } : p.kind === 'blocked' ? { background: '#c4343a' } : p.kind === 'open' ? { border: '1.5px solid var(--lime-text)' } : { background: 'var(--border)' }) }} />)}
          </span>
          <span className={`flex items-center justify-center gap-1.5 font-extrabold whitespace-nowrap ${compact ? 'text-[11.5px]' : 'text-[12.5px]'}`}>
            {c.openMin > 0 && <span aria-hidden className="rounded-full shrink-0" style={{ width: 7, height: 7, background: 'var(--lime-text)' }} />}
            {c.openMin > 0 ? (compact ? short(c.openMin) : `${short(c.openMin)} open`) : (compact ? c.games : games)}
          </span>
        </>
      )}
    </button>
  )
}

// Nearly full: exactly what is left, and (investors) one button to offer it.
export type OpenTime = { date: string; day: string; court: string; gaps: { from: number; to: number }[] }
export function StillOpen({ times, offer, onDay }: { times: OpenTime[]; offer: { venueSlug: string; slots: { date: string; from: string; to: string }[] } | null; onDay: (d: string) => void }) {
  const router = useRouter(), [sheet, setSheet] = useState(false), show = times.slice(0, 4), more = times.length - show.length
  return (
    <section className="rounded-[20px] px-4 py-3.5" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="week-still-open">
      <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Still open</div>
      {show.map((t, k) => (
        <button key={`${t.date}${t.court}`} type="button" onClick={() => onDay(t.date)} className="flex items-center gap-2 w-full text-left py-2.5" style={{ borderTop: k ? '1px solid var(--border)' : 'none', minHeight: 44 }}>
          <span className="flex-1 min-w-0 flex items-center gap-2 text-[13.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}><StatusDot kind="reg" text="" />{t.day} · {t.court}</span>
          <span className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{t.gaps.length === 1 ? fmtClockRange(fromMinutes(t.gaps[0].from), fromMinutes(t.gaps[0].to)) : `${t.gaps.length} gaps · ${short(t.gaps.reduce((n, g) => n + g.to - g.from, 0))}`}</span>
        </button>
      ))}
      {more > 0 && <div className="text-[12.5px] py-2" style={{ borderTop: '1px solid var(--border)', color: 'var(--text-muted)' }}>and {more} more</div>}
      {offer && offer.slots.length > 0 && <button type="button" onClick={() => setSheet(true)} className="btn-main btn-main-lime mt-2 sm:!w-[260px]" style={{ borderRadius: 14 }} data-testid="week-offer">{offer.slots.length === 1 ? 'Offer this time' : `Offer ${offer.slots.length} times`}</button>}
      {sheet && offer && <FillAllSheet venueSlug={offer.venueSlug} slots={offer.slots} onClose={() => setSheet(false)} onSent={() => { setSheet(false); router.refresh() }} />}
    </section>
  )
}
