'use client'
// The Board's day on a phone: every court side by side, a soft pill for each free half hour (as on a computer) and a solid
// block for each game, over exactly the time it takes. Tap a game to open it.
import { Fragment } from 'react'
import { toMinutes } from '@/lib/venue-hours'

const HOUR = 38
const hour = (m: number) => `${((Math.floor(m / 60) + 11) % 12) + 1}`, tight = (m: number) => `${hour(m)}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''}`
export default function DayPhone({ courts, rows, fromHour, hours, nowMin, look, onOpen, head }: {
  courts: { id: string; name: string }[]; rows: any[]; fromHour: number; hours: number; nowMin: number | null
  look: (b: any) => { background: string; color: string; label: string }; onOpen: (b: any, courtName: string) => void; head: (name: string) => React.ReactNode
}) {
  const start = fromHour * 60, y = (m: number) => ((m - start) / 60) * HOUR
  return (
    <div className="rounded-[18px] p-2 overflow-x-auto" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }} data-testid="day-phone">
      <div className="grid gap-x-1.5" style={{ gridTemplateColumns: `34px repeat(${courts.length}, minmax(${courts.length > 4 ? '66px' : '0'}, 1fr))` }}>
        <span />{courts.map(c => <span key={c.id} className="block min-w-0 pb-2">{head(c.name)}</span>)}
        <div className="relative" style={{ height: hours * HOUR }}>
          {Array.from({ length: hours }, (_, k) => <span key={k} className="absolute text-[10.5px] font-bold leading-none" style={{ top: k * HOUR + 4, color: 'var(--text-muted)' }}>{hour(start + k * 60)}{start + k * 60 < 720 ? 'am' : 'pm'}</span>)}
        </div>
        {courts.map(c => (
          <div key={c.id} className="relative" style={{ height: hours * HOUR }}>
            {Array.from({ length: hours * 2 }, (_, k) => start + k * 30).filter(m => !rows.some(b => b.court_id === c.id && toMinutes(b.start_time) < m + 30 && (toMinutes(b.end_time) || 1440) > m)).map(m => (
              <span key={m} aria-hidden data-testid="day-phone-pill" className="absolute left-0 right-0 rounded-[6px]" style={{ top: y(m) + 1.25, height: HOUR / 2 - 2.5, background: 'var(--bg-raised)' }} />))}
            {nowMin !== null && nowMin >= start && nowMin <= start + hours * 60 && <span aria-hidden className="absolute left-0 right-0" style={{ top: y(nowMin), borderTop: '2px solid var(--lime-text)', zIndex: 2 }} />}
            {rows.filter(b => b.court_id === c.id).map(b => {
              const s = toMinutes(b.start_time), e0 = toMinutes(b.end_time), e = e0 > s ? e0 : 1440, l = look(b), h = Math.max(16, y(e) - y(s) - 2.5), blocked = b.status === 'blocked'
              const inside = <Fragment><span className="block w-full truncate text-[11.5px] font-extrabold leading-tight px-0.5">{l.label}</span>{h >= 30 && <span className="block text-[9.5px] font-semibold leading-tight whitespace-nowrap" style={{ opacity: 0.85 }}>{tight(s)}–{tight(e)}</span>}{b.status === 'pending' && <span aria-hidden className="absolute rounded-full" style={{ right: 4, top: 4, width: 7, height: 7, background: '#F28C38', boxShadow: '0 0 0 1.5px #1c418f' }} />}</Fragment>
              const box = { position: 'absolute' as const, left: 0, right: 0, top: y(s) + 1.25, height: h, background: l.background, color: l.color, borderRadius: 9, zIndex: 1 }
              return blocked ? <span key={b.id} className="flex flex-col items-center justify-center text-center overflow-hidden" style={box}>{inside}</span>
                : <button key={b.id} type="button" onClick={() => onOpen(b, c.name)} data-testid="day-phone-game" aria-label={`${l.label}, ${c.name}, ${tight(s)} to ${tight(e)}${b.status === 'pending' ? ', to pay' : ''}. Open the booking`} className="flex flex-col items-center justify-center text-center overflow-hidden" style={box}>{inside}</button>
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
