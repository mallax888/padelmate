'use client'
// Move a game without dragging: pick a day, then tap a court beside a time. The game's own time comes first, with a free
// court already picked, so most moves are one tap.
import { useMemo, useState } from 'react'
import Sheet from '@/components/ui/Sheet'
import { freeSpots, shiftLabel } from '@/lib/free-spots'
import { fromMinutes, toMinutes, type WeekHours } from '@/lib/venue-hours'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { localDateStr } from '@/lib/utils'
import type { Spot } from '@/lib/spot'

const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-NZ', { timeZone: 'UTC', ...o })
const short = (d: string) => `${day(d, { weekday: 'short' })} ${day(d, { day: 'numeric' })}`
const plus = (d: string, n: number) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return localDateStr(x) }
const tile = (name: string) => /(\d+)\s*$/.exec(name)?.[1] ?? name.replace(/^court\s+/i, '').slice(0, 3)

export default function MoveSheet({ booking, who, courts, bookings, week, today, nowMin, busy, onClose, onMove }: {
  booking: any; who: string; courts: { id: string; name: string; type?: string | null }[]; bookings: any[]; week: WeekHours; today: string; nowMin: number; busy: boolean; onClose: () => void; onMove: (to: Spot) => void
}) {
  const old = toMinutes(booking.start_time), end = toMinutes(booking.end_time), minutes = (end > old ? end : 1440) - old
  const first = booking.date > today ? booking.date : today, near = [first, plus(first, 1), plus(first, 2)]
  const rowsFor = (d: string) => freeSpots({ courtIds: courts.map(c => c.id), bookings, week, date: d, minutes, moving: booking, today, nowMin })
  // The same time on the same kind of court, if one is free.
  const bestFor = (d: string) => { const free = rowsFor(d).find(r => r.start === old)?.free ?? [], kind = courts.find(c => c.id === booking.court_id)?.type; const c = free.find(x => courts.find(y => y.id === x)?.type === kind) ?? free[0]; return c ? { start: old, court: c } : null }
  const [date, setDate] = useState(first), [picked, setPicked] = useState<{ start: number; court: string } | null>(() => bestFor(first)), [early, setEarly] = useState(false)
  const all = useMemo(() => rowsFor(date).filter(r => r.free.length > 0), [date, bookings, nowMin]) // eslint-disable-line react-hooks/exhaustive-deps
  const later = all.filter(r => r.start >= old), sooner = all.filter(r => r.start < old), show = early || later.length === 0 ? all : later
  const go = (d: string) => { setDate(d); setPicked(bestFor(d)); setEarly(false) }
  const name = (id: string) => courts.find(c => c.id === id)?.name ?? 'Court', other = !near.includes(date)
  // Up to four courts on one line; more go on even lines, so a number is always in the same place.
  const cols = courts.length <= 4 ? courts.length : courts.length <= 8 ? Math.ceil(courts.length / 2) : 4
  const pill = 'rounded-full px-2.5 min-[350px]:px-3.5 text-[12.5px] font-extrabold inline-flex items-center justify-center whitespace-nowrap', look = (on: boolean) => on ? { background: '#d4f53c', color: '#17240a', border: '1px solid #d4f53c' } : { background: 'transparent', color: 'var(--text-primary)', border: '1px solid var(--border)' }
  return (
    <Sheet label="Move game" title="Tap a court" sub={`${who} · now ${name(booking.court_id)}, ${booking.date === date ? '' : `${short(booking.date)}, `}${fmtClockRange(booking.start_time, booking.end_time)}`} onClose={onClose} testId="move-game" busy={busy}
      action={busy ? 'Moving…' : picked ? `${date === booking.date ? '' : `${short(date)}, `}${name(picked.court)}, ${fmtClock(fromMinutes(picked.start))}` : 'Move'} disabled={!picked} why={!picked && 'Tap a free court first'}
      onAction={() => picked && onMove({ date, start: fromMinutes(picked.start), courtId: picked.court })}>
      <div className="flex flex-wrap gap-1.5 min-[350px]:gap-2 mt-4">
        {near.map(d => <button key={d} type="button" aria-pressed={d === date} onClick={() => go(d)} data-testid="move-game-day" className={pill} style={{ minHeight: 40, ...look(d === date) }}>{short(d)}</button>)}
        <label className={`${pill} relative overflow-hidden cursor-pointer focus-within:ring-2`} style={{ minHeight: 40, ...look(other) }}>
          {other ? `${short(date)} ${day(date, { month: 'short' })}` : 'More days'}
          <input type="date" aria-label="Another day" value={date} min={today} onChange={e => e.target.value && go(e.target.value)} onClick={e => { try { (e.currentTarget as any).showPicker?.() } catch { /* opens by itself on phones */ } }} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
        </label>
      </div>
      {all.length === 0 ? <p className="text-[13.5px] mt-5" style={{ color: 'var(--text-muted)' }}>No court is free for {minutes} minutes that day. Try another day.</p> : (
        <div className="mt-4" data-testid="move-game-list">
          {!early && later.length > 0 && sooner.length > 0
            ? <button type="button" onClick={() => setEarly(true)} className="text-[13px] font-extrabold" style={{ minHeight: 40, color: 'var(--label-blue)' }}>Earlier times ›</button>
            : null}
          <div className="flex justify-between text-[10.5px] font-extrabold uppercase pb-1.5" style={{ letterSpacing: '0.12em', color: 'var(--text-muted)' }}><span>Start</span><span>Free courts</span></div>
          {show.map(r => (
            <div key={r.start} className="flex items-center gap-2 py-2" style={{ borderTop: '1px solid var(--border)' }} data-testid="move-game-row">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{fmtClock(fromMinutes(r.start))}</span>
                <span className="block text-[11.5px]" style={{ color: r.start === old ? 'var(--lime-text)' : 'var(--text-muted)', fontWeight: r.start === old ? 800 : 500 }}>{shiftLabel(r.start, old)}</span>
              </span>
              <span className="shrink-0 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}>
                {courts.map(c => {
                  const free = r.free.includes(c.id), on = picked?.start === r.start && picked.court === c.id
                  return <button key={c.id} type="button" disabled={!free} aria-pressed={on} aria-label={`${c.name}, ${fmtClock(fromMinutes(r.start))}${free ? '' : ', taken'}`} onClick={() => setPicked({ start: r.start, court: c.id })} data-testid="move-game-court"
                    className="rounded-[12px] text-[16px] font-black w-10 min-[350px]:w-11 h-11" style={{ ...(on ? { background: '#d4f53c', color: '#17240a' } : free ? { background: 'linear-gradient(165deg,#2f6fd6,#1d3f8d)', color: '#ffffff' } : { background: 'var(--bg-base)', color: 'var(--text-subtle)', textDecoration: 'line-through' }) }}>{tile(c.name)}</button>
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  )
}
