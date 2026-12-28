'use client'

import { whyNot } from '@/lib/why'
import { fmtClock } from '@/lib/clock'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'
import toast from 'react-hot-toast'
import { localDateStr } from '@/lib/utils'
import { dayHours, slotTimes, toMinutes, type WeekHours } from '@/lib/venue-hours'
import { readBusy } from '@/lib/court-busy'
import Sheet, { SheetLabel } from '@/components/ui/Sheet'

export default function RescheduleModal({
  bookingId,
  courtId,
  courtLabel,
  venueName,
  durationMinutes,
  bookingWindowDays,
  hours,
  onClose,
  onRescheduled,
  rain = false,
}: {
  bookingId: string
  courtId: string
  courtLabel: string
  venueName: string
  durationMinutes: number
  bookingWindowDays: number
  // The club's opening hours (default 07:00-22:00 when it hasn't set any).
  hours?: WeekHours | null
  onClose: () => void
  onRescheduled: () => void
  // Moving because rain is likely: the server allows it whatever the notice.
  rain?: boolean
}) {
  const supabase = createClient()
  const minDate = localDateStr(new Date(Date.now() + 24 * 60 * 60 * 1000))
  const maxDate = localDateStr(new Date(Date.now() + bookingWindowDays * 24 * 60 * 60 * 1000))

  const [date, setDate] = useState(minDate)
  const [time, setTime] = useState<string | null>(null)
  const [takenSlots, setTakenSlots] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setTime(null)
    readBusy(supabase, (q: any) => q
      .select('start_time, duration_minutes')
      .eq('court_id', courtId)
      .eq('date', date)
      .in('status', ['confirmed', 'blocked'])
      .neq('id', bookingId))
      .then((data: any) => {
        const taken: string[] = []
        ;(data ?? []).forEach((b: any) => {
          const startHour = parseInt(b.start_time.slice(0, 2))
          const startMin = parseInt(b.start_time.slice(3, 5))
          const startTotal = startHour * 60 + startMin
          for (let m = 0; m < (b.duration_minutes ?? 60); m += 30) {
            const t = startTotal + m
            taken.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`)
          }
        })
        setTakenSlots(taken)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, courtId])

  // Times on offer for the chosen day, and where the day ends: a booking has to
  // finish by closing time, and a closed day offers nothing.
  const openingDay = dayHours(hours, date)
  const timeSlots = slotTimes(openingDay, 30)
  const closeMinutes = openingDay ? toMinutes(openingDay.close) : 0

  const isSlotAvailable = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    const startTotal = h * 60 + m
    for (let offset = 0; offset < durationMinutes; offset += 30) {
      const cur = startTotal + offset
      if (cur >= closeMinutes) return false
      const curT = `${String(Math.floor(cur / 60)).padStart(2, '0')}:${String(cur % 60).padStart(2, '0')}`
      if (takenSlots.includes(curT)) return false
    }
    return true
  }

  const handleConfirm = async () => {
    if (!time) return
    setSubmitting(true)
    const res = await fetch('/api/reschedule-booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId, newDate: date, newStartTime: time, ...(rain ? { rain: true } : {}) }),
    })
    const data = await res.json()
    setSubmitting(false)
    if (!res.ok) {
      toast.error(data.error ?? 'Could not reschedule — please try again.')
      return
    }
    toast.success('Booking rescheduled.')
    onRescheduled()
  }

  // The next three days as one-tap choices; any other day through the calendar.
  const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-NZ', { timeZone: 'UTC', ...o })
  const short = (d: string) => `${day(d, { weekday: 'short' })} ${day(d, { day: 'numeric' })}`
  const near = [1, 2, 3].map(n => localDateStr(new Date(Date.now() + n * 24 * 60 * 60 * 1000))).filter(d => d <= maxDate)
  const other = !near.includes(date)
  const pill = 'rounded-full text-[13px] font-extrabold inline-flex items-center justify-center whitespace-nowrap'
  const look = (on: boolean) => on ? { background: '#d4f53c', color: '#17240a', border: '1px solid #d4f53c' } : { background: 'transparent', color: 'var(--text-primary)', border: '1px solid var(--border)' }

  return (
    <Sheet label="Move booking" title="Pick a new time" sub={`${courtLabel} · ${venueName}`} onClose={onClose} testId="move-booking"
      action={submitting ? 'Moving…' : time ? `Move to ${day(date, { weekday: 'short' })} ${fmtClock(time)}` : 'Move booking'} onAction={handleConfirm} busy={submitting} disabled={!time} why={!time && 'Pick a start time first'}>
      <SheetLabel>Day</SheetLabel>
      <div className="flex flex-wrap gap-2">
        {near.map(d => <button key={d} type="button" aria-pressed={d === date} onClick={() => setDate(d)} data-testid="move-day" className={`${pill} px-4`} style={{ minHeight: 42, ...look(d === date) }}>{short(d)}</button>)}
        {/* The phone's own calendar, under a pill that looks like the others. */}
        <label className={`${pill} px-4 relative overflow-hidden cursor-pointer focus-within:ring-2`} style={{ minHeight: 42, ...look(other) }}>
          {other ? `${short(date)} ${day(date, { month: 'short' })}` : 'Another day'}
          <input type="date" aria-label="Another day" value={date} min={minDate} max={maxDate} onChange={e => e.target.value && setDate(e.target.value)} onClick={e => { try { (e.currentTarget as any).showPicker?.() } catch { /* opens by itself on phones */ } }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
        </label>
      </div>
      <SheetLabel>Start time</SheetLabel>
      {timeSlots.length === 0
        ? <p className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>{venueName} is closed that day. Pick another day.</p>
        : <>
            <div className="grid grid-cols-4 gap-2" data-testid="move-times">
              {timeSlots.map(t => {
                const free = isSlotAvailable(t), on = t === time
                return <button key={t} type="button" aria-pressed={on} {...whyNot(!free && "That time isn't free. Pick another one", () => setTime(t))} className={`${pill} !text-[12.5px] aria-disabled:!opacity-100`}
                  style={{ minHeight: 40, ...look(on), ...(free ? {} : { color: 'var(--text-subtle)', textDecoration: 'line-through' }) }}>{fmtClock(t)}</button>
              })}
            </div>
            <p className="text-[12px] mt-2.5" style={{ color: 'var(--text-muted)' }}>Crossed-out times aren&apos;t free.</p>
          </>}
    </Sheet>
  )
}
