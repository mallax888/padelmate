'use client'
// The Board's small parts, the same on a phone and a computer: its colours, the key to them, the days along the top and
// the day in one line.
import { fmtClock } from '@/lib/clock'
import { fullWord } from '@/lib/court-busy'
import { fromMinutes } from '@/lib/venue-hours'
import type { WeekCell } from '@/lib/week-full'

// One meaning per colour, on every view: blue is booked, green is open play, red is blocked, and an orange dot is not paid.
export const BOARD_LOOK = {
  booked: 'linear-gradient(160deg,#2f6fd6,#2050ad)',
  open: 'linear-gradient(160deg,#1a7d50,#0f5c38)',
  blocked: 'repeating-linear-gradient(135deg,#83303a 0 7px,#93383f 7px 14px)',
} as const
export const BOARD_DOT = { booked: '#2f6fd6', open: '#1f9a5f', blocked: '#c4343a', owe: '#F28C38' } as const
export type BoardKind = keyof typeof BOARD_LOOK

export const Dot = ({ color, size = 9 }: { color: string; size?: number }) => <i aria-hidden className="inline-block rounded-full shrink-0" style={{ width: size, height: size, background: color }} />

export function BoardKey({ hint }: { hint?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 px-1 text-[12px] font-bold" style={{ color: 'var(--text-muted)' }} data-testid="board-key">
      {([['Booked', BOARD_DOT.booked], ['Open play', BOARD_DOT.open], ['Blocked', BOARD_DOT.blocked], ['Not paid', BOARD_DOT.owe]] as const).map(([w, c]) => <span key={w} className="inline-flex items-center gap-1.5"><Dot color={c} />{w}</span>)}
      {hint && <span className="hidden md:inline ml-auto font-semibold">{hint}</span>}
    </div>
  )
}

export function CourtHead({ name }: { name: string }) {
  const n = /^Court\s+(\d+)$/i.exec(name.trim())?.[1]
  return (
    <span className="block text-center leading-none font-black min-w-0" style={{ color: 'var(--text-primary)' }}>
      {n ? <><span className="block text-[9px] md:text-[10px]" style={{ letterSpacing: '0.1em', color: 'var(--text-muted)' }}>COURT</span><span className="block text-[16px] md:text-[18px] mt-1">{n}</span></> : <span className="block text-[12px] md:text-[14px] truncate py-1.5">{name}</span>}
    </span>
  )
}

const add = (f: (c: WeekCell) => number, cells: WeekCell[]) => cells.reduce((t, c) => t + f(c), 0)
/** How much of a day is booked, 0 to 1. Never 1 while anything is or was empty. */
export function dayFull(cells: WeekCell[]): number {
  const can = add(c => c.canSellMin, cells), open = cells.filter(c => c.canSellMin > 0)
  if (can <= 0) return 0
  return open.every(c => c.state === 'full') ? 1 : Math.min(0.99, add(c => c.bookedMin, cells) / can)
}

const part = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', ...o }).format(new Date(d + 'T12:00:00Z'))

// Monday to Sunday, each with the bar that says how full it is (the same bar players see in the calendar).
export function DayStrip({ days, picked, today, full, onPick }: { days: string[]; picked: string; today: string; full: (d: string) => number; onPick: (d: string) => void }) {
  return (
    <div className="grid grid-cols-7 gap-1 md:gap-2" data-testid="day-strip">
      {days.map(d => {
        const on = d === picked, f = full(d)
        return (
          <button key={d} type="button" onClick={() => onPick(d)} aria-pressed={on} data-testid="strip-day" data-date={d} aria-label={`${part(d, { weekday: 'long' })} ${part(d, { day: 'numeric' })} ${part(d, { month: 'long' })}${d === today ? ', today' : ''}, ${fullWord(f)}`}
            className="rounded-[13px] flex flex-col items-center justify-center gap-[5px] min-w-0" style={{ height: 62, ...(on ? { background: 'linear-gradient(150deg,#2f6fd6,#1c418f)', border: '1.5px solid #d4f53c', color: '#fff' } : { background: 'var(--bg-raised)', border: '1.5px solid var(--border)', color: 'var(--text-primary)', opacity: d < today ? 0.6 : 1 }) }}>
            <span className="text-[10.5px] md:text-[12px] font-extrabold leading-none" style={{ color: d === today ? (on ? '#d4f53c' : 'var(--lime-text)') : on ? '#fff' : 'var(--text-muted)' }}>{d === today ? 'Today' : part(d, { weekday: 'short' })}</span>
            <span className="text-[16px] md:text-[18px] font-black leading-none">{part(d, { day: 'numeric' })}</span>
            <span aria-hidden className="block rounded-full overflow-hidden" style={{ width: 28, maxWidth: '64%', height: 4, background: on ? 'rgba(255,255,255,.28)' : 'color-mix(in srgb, var(--text-subtle) 38%, transparent)' }}>
              <span className="block h-full rounded-full" style={{ width: `${f > 0 ? Math.max(8, Math.round(f * 100)) : 0}%`, background: on ? '#d4f53c' : '#5b9bff' }} />
            </span>
          </button>
        )
      })}
    </div>
  )
}

// The day in one line, beside the days on a computer: games, how full, and when a court is next free. Money for the investor only.
export function DaySummary({ cells, games, over, money }: { cells: WeekCell[]; games: number; over: boolean; money?: string }) {
  const f = dayFull(cells), pct = Math.floor(f * 100), first = Math.min(...cells.flatMap(c => c.gaps.map(g => g.from))), shut = cells.every(c => c.canSellMin <= 0), R = 19, round = 2 * Math.PI * R
  const line = shut ? 'No courts open' : over ? `${pct}% was booked` : `${pct}% booked. ${Number.isFinite(first) ? `Next free ${fmtClock(fromMinutes(first))}` : 'Nothing left'}`
  return (
    <div className="hidden md:flex items-center gap-3.5 rounded-[16px] px-4 text-white min-w-0" style={{ background: 'linear-gradient(140deg,#2f6fd6,#1c418f)' }} data-testid="day-summary">
      <svg width="44" height="44" viewBox="0 0 48 48" className="shrink-0" aria-hidden><circle cx="24" cy="24" r={R} fill="none" stroke="#fff" strokeOpacity=".25" strokeWidth="6" />{f > 0 && <circle cx="24" cy="24" r={R} fill="none" stroke="#d4f53c" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${f * round} ${round}`} transform="rotate(-90 24 24)" />}</svg>
      <div className="min-w-0">
        <div className="text-[16px] font-black leading-tight">{games} {games === 1 ? 'game' : 'games'}</div>
        <div className="text-[12.5px] leading-snug" style={{ color: '#dbe7fb' }}>{line}{money && <span className="block" data-testid="day-summary-money">{money}</span>}</div>
      </div>
    </div>
  )
}
