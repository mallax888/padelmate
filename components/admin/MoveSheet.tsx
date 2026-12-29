'use client'
// Move a game without dragging: pick a day, then tap a court beside a time. The game's own time comes first, with a free
// court already picked, so most moves are one tap.
import { useMemo, useState } from 'react'
import Sheet from '@/components/ui/Sheet'
import { freeSpots, shiftLabel } from '@/lib/free-spots'
import { fromMinutes, toMinutes, type WeekHours } from '@/lib/venue-hours'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { CourtTiles, DayPills, plusDays as plus, shortDay as short } from '@/components/booking/CourtList'
import type { Spot } from '@/lib/spot'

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
  const name = (id: string) => courts.find(c => c.id === id)?.name ?? 'Court'
  return (
    <Sheet label="Move game" title="Tap a court" sub={`${who} · now ${name(booking.court_id)}, ${booking.date === date ? '' : `${short(booking.date)}, `}${fmtClockRange(booking.start_time, booking.end_time)}`} onClose={onClose} testId="move-game" busy={busy}
      action={busy ? 'Moving…' : picked ? `${date === booking.date ? '' : `${short(date)}, `}${name(picked.court)}, ${fmtClock(fromMinutes(picked.start))}` : 'Move'} disabled={!picked} why={!picked && 'Tap a free court first'}
      onAction={() => picked && onMove({ date, start: fromMinutes(picked.start), courtId: picked.court })}>
      <DayPills near={near} date={date} min={today} onPick={go} testId="move-game-day" />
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
              <CourtTiles courts={courts} at={fmtClock(fromMinutes(r.start))} free={r.free} picked={picked?.start === r.start ? picked.court : null} onPick={court => setPicked({ start: r.start, court })} testId="move-game-court" />
            </div>
          ))}
        </div>
      )}
    </Sheet>
  )
}
