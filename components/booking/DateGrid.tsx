'use client'
// "When?": every day that can be booked, in view at once, as a calendar (weeks run Monday to Sunday). The bar under a
// date is how full that day is.
import { fullWord } from '@/lib/court-busy'

const HEAD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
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

export default function DateGrid({ dates, picked, full, onPick, onLook }: {
  dates: string[]; picked: string | null
  /** How full each day is, 0 to 1. Missing until it's known. */ full: Record<string, number>
  onPick: (d: string) => void
  /** The mouse (or keyboard) is on this day: the panel beside it shows that day. */ onLook?: (d: string | null) => void
}) {
  if (!dates.length) return null
  const first = dates[0], last = dates[dates.length - 1]
  const before = (at(first).getUTCDay() + 6) % 7, after = (7 - ((before + dates.length) % 7)) % 7
  const faint = (d: string) => <span key={d} aria-hidden className="grid place-items-center text-[15px] lg:text-[17px] font-bold" style={{ color: 'var(--text-subtle)', opacity: 0.55 }}>{fmt(d, { day: 'numeric' })}</span>
  const known = dates.some(d => full[d] !== undefined)
  return (
    <div className="-mx-2.5 sm:mx-0">
      <div className="grid grid-cols-7 gap-1 sm:gap-2" data-testid="date-grid" onMouseLeave={() => onLook?.(null)}>
        {HEAD.map(h => <span key={h} aria-hidden className="text-center text-[11px] font-extrabold pb-0.5" style={{ color: 'var(--text-muted)' }}>{h}</span>)}
        {Array.from({ length: before }, (_, i) => faint(add(first, i - before)))}
        {dates.map((d, i) => {
          const on = d === picked, n = fmt(d, { day: 'numeric' }), f = full[d], tag = i === 0 ? 'Today' : n === '1' ? fmt(d, { month: 'short' }) : null
          return (
            <button key={d} type="button" onClick={() => onPick(d)} onMouseEnter={() => onLook?.(d)} onFocus={() => onLook?.(d)} data-testid="date-tile" data-date={d} data-picked={on ? 'yes' : undefined} aria-pressed={on}
              aria-label={`${fmt(d, { weekday: 'long' })} ${fmt(d, { day: 'numeric' })} ${fmt(d, { month: 'long' })}${i === 0 ? ', today' : ''}${f === undefined ? '' : `, ${fullWord(f)}`}`}
              className="date-day relative rounded-[13px] sm:rounded-[15px] flex flex-col items-center justify-center gap-1.5 h-[52px] sm:h-[62px]" style={on ? { background: 'linear-gradient(165deg, #2f6fd6, #1d3f8d)', border: `2px solid ${LIME}`, color: '#fff' } : undefined}>
              {tag && <span className="absolute top-[4px] left-0 right-0 text-center text-[8.5px] sm:text-[9.5px] font-black uppercase leading-none" style={{ letterSpacing: '0.06em', color: on ? '#fff' : i === 0 ? 'var(--label-blue)' : 'var(--lime-text)' }}>{tag}</span>}
              <span className={`text-[17px] sm:text-[20px] font-black leading-none ${tag ? 'mt-2.5' : ''}`}>{n}</span>
              {f !== undefined && <Bar full={f} on={on} />}
            </button>
          )
        })}
        {Array.from({ length: after }, (_, i) => faint(add(last, i + 1)))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3.5 px-1 text-[12px] font-bold" style={{ color: 'var(--text-muted)' }}>
        {known && [['Quiet', 0.2], ['Filling up', 0.55], ['Nearly full', 0.92]].map(([w, f]) => <span key={w} className="inline-flex items-center gap-1.5"><Bar full={f as number} width={26} />{w}</span>)}
        <span className="sm:ml-auto" data-testid="date-range">{short(first)} to {short(last)}</span>
      </div>
    </div>
  )
}
