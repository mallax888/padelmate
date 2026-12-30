'use client'
// "When?": always the next four weeks, starting today, seven across. Every day in it can be booked, so nothing is ever
// greyed out, whatever the date. The line under a date is how full that day is.
import { fullLevel, fullWord } from '@/lib/court-busy'

const at = (d: string) => new Date(d + 'T12:00:00Z')
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', ...o }).format(at(d))
const short = (d: string) => `${fmt(d, { weekday: 'short' })} ${fmt(d, { day: 'numeric' })} ${fmt(d, { month: 'short' })}`
const BLUE = '#5b9bff', LIME = '#d4f53c'

// Three pieces: one lit is quiet, two filling up, three nearly full. Countable at a glance, without reading a length.
function Bar({ level, on = false, width = 34 }: { level: 0 | 1 | 2 | 3; on?: boolean; width?: number }) {
  return (
    <span aria-hidden className="flex gap-[2px]" style={{ width, maxWidth: '74%', height: 5 }} data-testid="busy-line" data-level={level}>
      {[1, 2, 3].map(n => <span key={n} className="flex-1 h-full rounded-full" style={{ background: n <= level ? (on ? LIME : BLUE) : on ? 'rgba(255,255,255,.28)' : 'color-mix(in srgb, var(--text-subtle) 38%, transparent)' }} />)}
    </span>
  )
}

// Every box is the same size: the day, the date on its square, the month, and how full it is.
const TILE = 'rounded-[13px] sm:rounded-[15px] flex flex-col items-center justify-center gap-[4px] sm:gap-[7px] h-[78px] sm:h-[104px] min-w-0'
const small = 'text-[10.5px] sm:text-[12.5px] font-extrabold leading-none'

export default function DateGrid({ dates, picked, full, onPick, onLook }: {
  /** The days that can be booked, today first. */ dates: string[]; picked: string | null
  /** How full each day is, 0 to 1. Missing until it's known. */ full: Record<string, number>
  onPick: (d: string) => void
  /** The mouse (or keyboard) is on this day: the panel beside it shows that day. */ onLook?: (d: string | null) => void
}) {
  if (!dates.length) return null
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 mb-2.5 px-0.5">
        <div className="text-[16.5px] font-bold leading-tight" style={{ color: 'var(--text-primary)', letterSpacing: '-0.01em', fontFamily: 'var(--font-display), Manrope, sans-serif' }} data-testid="weeks-name">Next {dates.length / 7} weeks</div>
        <span className="text-[13px] font-bold whitespace-nowrap" style={{ color: 'var(--text-muted)' }} data-testid="date-range">to {short(dates[dates.length - 1])}</span>
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-2" data-testid="date-grid" onMouseLeave={() => onLook?.(null)}>
        {dates.map((d, i) => {
          const on = d === picked, f = full[d]
          return (
            <button key={d} type="button" onClick={() => onPick(d)} onMouseEnter={() => onLook?.(d)} onFocus={() => onLook?.(d)} data-testid="date-tile" data-date={d} data-picked={on ? 'yes' : undefined} aria-pressed={on}
              aria-label={`${fmt(d, { weekday: 'long' })} ${fmt(d, { day: 'numeric' })} ${fmt(d, { month: 'long' })}${i === 0 ? ', today' : ''}${f === undefined ? '' : `, ${fullWord(f)}`}`}
              className={`date-day ${TILE}`} style={on ? { background: 'linear-gradient(165deg, #2f6fd6, #1d3f8d)', border: `2px solid ${LIME}`, color: '#fff' } : undefined}>
              <span className={small} style={{ color: on ? 'inherit' : i === 0 ? 'var(--lime-text)' : 'var(--text-primary)' }}>{i === 0 ? 'Today' : fmt(d, { weekday: 'short' })}</span>
              <span className="grid place-items-center w-8 h-[26px] sm:w-10 sm:h-[34px] rounded-[10px] text-[16px] sm:text-[19px] font-black leading-none" style={on ? { background: LIME, color: '#17240a' } : { background: 'linear-gradient(160deg, #3a73dc, #1d3f8d)', color: '#fff' }}>{fmt(d, { day: 'numeric' })}</span>
              <span className={small} style={{ color: on ? 'inherit' : 'var(--text-muted)' }}>{fmt(d, { month: 'short' })}</span>
              {f !== undefined ? <Bar level={fullLevel(f)} on={on} /> : <span aria-hidden style={{ height: 5 }} />}
            </button>
          )
        })}
      </div>
      {/* Its line is always there, so the page doesn't jump when the bars arrive. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3.5 px-1 text-[12px] font-bold" style={{ color: 'var(--text-muted)', minHeight: 18 }}>
        {dates.some(d => full[d] !== undefined) && ([['Quiet', 1], ['Filling up', 2], ['Nearly full', 3]] as const).map(([w, n]) => <span key={w} className="inline-flex items-center gap-1.5"><Bar level={n} width={28} />{w}</span>)}
      </div>
    </div>
  )
}
