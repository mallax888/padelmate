'use client'
// "When?": one real month at a time, weeks running Monday to Sunday in full rows. Blue can be booked, dark has gone or
// isn't open yet, grey belongs to the month before or after. The bar under a date is how full that day is.
import { useState } from 'react'
import { fullWord } from '@/lib/court-busy'
import { whyNot } from '@/lib/why'

const at = (d: string) => new Date(d + 'T12:00:00Z')
const add = (d: string, n: number) => new Date(at(d).getTime() + n * 86400000).toISOString().slice(0, 10)
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', ...o }).format(at(d))
const short = (d: string) => `${fmt(d, { day: 'numeric' })} ${fmt(d, { month: 'short' })}`
const BLUE = '#5b9bff', LIME = '#d4f53c'

function Bar({ full, on = false, width = 34 }: { full: number; on?: boolean; width?: number }) {
  return (
    <span aria-hidden className="block rounded-full overflow-hidden" style={{ width, maxWidth: '64%', height: 4, background: on ? 'rgba(255,255,255,.28)' : 'color-mix(in srgb, var(--text-subtle) 38%, transparent)' }}>
      <span className="block h-full rounded-full" style={{ width: `${full > 0 ? Math.max(8, Math.round(full * 100)) : 0}%`, background: on ? LIME : BLUE }} />
    </span>
  )
}

// Every box is the same size: the day, the date on its square, the month, and the bar.
const TILE = 'rounded-[13px] sm:rounded-[15px] flex flex-col items-center justify-center gap-[5px] sm:gap-[7px] h-[82px] sm:h-[100px] min-w-0'
const GREY = { background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-subtle)', opacity: 0.6 } as const
type Look = 'open' | 'on' | 'shut' | 'grey' // can be booked, picked, can't be, or another month's
const SQUARE: Record<Look, React.CSSProperties> = { open: { background: 'linear-gradient(160deg, #3a73dc, #1d3f8d)', color: '#fff' }, on: { background: LIME, color: '#17240a' }, shut: { background: 'var(--bg-base)' }, grey: {} }
function Face({ d, look, today = false }: { d: string; look: Look; today?: boolean }) {
  return (
    <>
      <span className="text-[10.5px] sm:text-[12.5px] font-extrabold leading-none" style={{ color: today && look !== 'on' ? 'var(--lime-text)' : look === 'open' ? 'var(--text-primary)' : 'inherit' }}>{today ? 'Today' : fmt(d, { weekday: 'short' })}</span>
      <span className="grid place-items-center w-8 h-7 sm:w-10 sm:h-[34px] rounded-[10px] text-[16px] sm:text-[19px] font-black leading-none" style={SQUARE[look]}>{fmt(d, { day: 'numeric' })}</span>
      <span className="text-[10.5px] sm:text-[12.5px] font-extrabold leading-none" style={{ color: look === 'open' ? 'var(--text-muted)' : 'inherit' }}>{fmt(d, { month: 'short' })}</span>
      {look === 'shut' && <span aria-hidden style={{ height: 4 }} />}
    </>
  )
}

const monthOf = (d: string) => d.slice(0, 7)
const step = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1, 12)).toISOString().slice(0, 7)

export default function DateGrid({ dates, picked, full, onPick, onLook }: {
  dates: string[]; picked: string | null
  /** How full each day is, 0 to 1. Missing until it's known. */ full: Record<string, number>
  onPick: (d: string) => void
  /** The mouse (or keyboard) is on this day: the panel beside it shows that day. */ onLook?: (d: string | null) => void
}) {
  const [early, setEarly] = useState(false) // the weeks that have gone are folded away on a phone until asked for
  const [turned, setTurned] = useState<string | null>(null) // the month they turned to; otherwise the picked day's, or this one
  if (!dates.length) return null
  const first = dates[0], last = dates[dates.length - 1], can = new Set(dates)
  const month = turned && turned >= monthOf(first) && turned <= monthOf(last) ? turned : monthOf(picked && can.has(picked) ? picked : first)
  // The whole month, made up to full weeks (Monday to Sunday) with the days either side of it.
  const one = `${month}-01`, before = (at(one).getUTCDay() + 6) % 7, length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
  const days = Array.from({ length: Math.ceil((before + length) / 7) * 7 }, (_, i) => add(one, i - before))
  // Late in the month a phone would open on days that have gone: two weeks or more of them fold into one button.
  const gone = Math.floor(days.filter(d => d < first).length / 7) * 7, fold = !early && gone >= 14 ? gone : 0
  const back = month > monthOf(first), on = month < monthOf(last)
  const name = (m: string, o: 'long' | 'short' = 'long') => fmt(`${m}-01`, { month: o })
  const turn = 'rounded-[13px] px-3.5 text-[14px] font-black inline-flex items-center justify-center min-w-[44px]'
  return (
    <div className="-mx-2.5 sm:mx-0">
      <div className="flex items-center justify-between gap-2 mb-3 px-1">
        <div className="text-[21px] sm:text-[24px] font-bold leading-none" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em', fontFamily: 'var(--font-display), Manrope, sans-serif' }} aria-live="polite" data-testid="month-name" data-month={month}>{name(month)}</div>
        <div className="flex gap-2">
          <button type="button" aria-label={back ? `Back to ${name(step(month, -1))}` : 'Earlier'} data-testid="month-back" {...whyNot(!back && 'Those days have been and gone', () => { setTurned(step(month, -1)); onLook?.(null) })} className={turn} style={{ minHeight: 44, background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>‹{back ? ` ${name(step(month, -1), 'short')}` : ''}</button>
          <button type="button" aria-label={on ? `On to ${name(step(month, 1))}` : 'Later'} data-testid="month-next" {...whyNot(!on && `You can book up to ${short(last)}`, () => { setTurned(step(month, 1)); onLook?.(null) })} className={turn} style={{ minHeight: 44, ...(on ? { background: LIME, border: `1px solid ${LIME}`, color: '#17240a' } : { background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-primary)' }) }}>{on ? `${name(step(month, 1))} ` : ''}›</button>
        </div>
      </div>
      {fold > 0 && <button type="button" onClick={() => setEarly(true)} data-testid="show-early" className="sm:hidden w-full rounded-[13px] mb-1.5 text-[13.5px] font-extrabold" style={{ minHeight: 44, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>Show {fmt(days.find(d => monthOf(d) === month)!, { day: 'numeric' })}–{fmt(days[fold - 1], { day: 'numeric' })} {name(month)} ⌄</button>}
      <div className="grid grid-cols-7 gap-1 sm:gap-2" data-testid="date-grid" onMouseLeave={() => onLook?.(null)}>
        {days.map((d, k) => {
          const mine = monthOf(d) === month
          // Gone, or not open yet: this month's stay dark, the other months' are grey. A tap says why.
          if (!can.has(d)) return (
            <button key={d} type="button" tabIndex={-1} aria-hidden data-testid="date-off" data-date={d} {...whyNot(d < first ? 'That day has been and gone' : `You can book up to ${short(last)}`)} className={`${k < fold ? TILE.replace('flex ', 'hidden sm:flex ') : TILE} day-off`} style={mine ? { background: 'var(--bg-raised)', border: '1px solid var(--border)', color: 'var(--text-muted)' } : GREY}>
              <Face d={d} look={mine ? 'shut' : 'grey'} />
              {!mine && <span aria-hidden style={{ height: 4 }} />}
            </button>
          )
          const isOn = d === picked, f = full[d]
          return (
            <button key={d} type="button" onClick={() => onPick(d)} onMouseEnter={() => onLook?.(d)} onFocus={() => onLook?.(d)} data-testid="date-tile" data-date={d} data-picked={isOn ? 'yes' : undefined} aria-pressed={isOn}
              aria-label={`${fmt(d, { weekday: 'long' })} ${fmt(d, { day: 'numeric' })} ${fmt(d, { month: 'long' })}${d === first ? ', today' : ''}${f === undefined ? '' : `, ${fullWord(f)}`}`}
              className={`date-day ${TILE}`} style={isOn ? { background: 'linear-gradient(165deg, #2f6fd6, #1d3f8d)', border: `2px solid ${LIME}`, color: '#fff' } : mine ? undefined : GREY}>
              <Face d={d} today={d === first} look={isOn ? 'on' : mine ? 'open' : 'grey'} />
              {f !== undefined ? <Bar full={f} on={isOn} /> : <span aria-hidden style={{ height: 4 }} />}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3.5 px-1 text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>
        {dates.some(d => full[d] !== undefined) && [['Quiet', 0.2], ['Filling up', 0.55], ['Nearly full', 0.92]].map(([w, f]) => <span key={w} className="inline-flex items-center gap-1.5"><Bar full={f as number} width={26} />{w}</span>)}
        <span className="sm:ml-auto" data-testid="date-range">Book up to {short(last)}</span>
      </div>
    </div>
  )
}
