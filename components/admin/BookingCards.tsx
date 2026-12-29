'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { fmtClock } from '@/lib/clock'
import { Dot } from '@/components/admin/BoardParts'
import type { BookingRow, Marks } from '@/components/admin/BookingsList'

// The Bookings list on a phone: under each time, a row per court. A tap opens the booking. Swiping a row left (or
// pressing and holding it) shows a red Cancel behind it as a shortcut; it still asks "are you sure" first.

const PANEL = 96            // width of the red Cancel behind a row
const OPEN_AT = 40          // how far a swipe must go to stay open
const HOLD_MS = 550         // press and hold

const courtNumber = (name: string | undefined | null) => (name?.match(/\d+/)?.[0] ?? (name ?? '?').slice(0, 1))
const canCancel = (status: string) => status !== 'cancelled' && status !== 'blocked'

export default function BookingCards({ days, marks, head, onOpen, onCancel }: {
  days: { key: string; rows: BookingRow[] }[]
  marks: (b: BookingRow) => Marks
  head: (date: string, rows: BookingRow[]) => React.ReactNode
  onOpen: (b: BookingRow) => void
  onCancel: (id: string) => Promise<boolean>
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; dx: number } | null>(null)
  const start = useRef<{ id: string; x: number; y: number; moved: boolean; opened: boolean } | null>(null)
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null)
  const justOpened = useRef(false)
  // A tap opens on the click that ends it, never on the finger lifting: the pop-up would already be there and the same tap
  // would press whatever is under it.
  const tapped = useRef<string | null>(null)
  // The live drag, for the release handler: state can be a render behind when the finger lifts.
  const dragNow = useRef<{ id: string; dx: number } | null>(null)

  const open = useCallback((id: string) => setOpenId(id), [])

  // A tap anywhere else closes the open card.
  useEffect(() => {
    if (!openId) return
    const close = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest('[data-booking-id]')
      if (el?.getAttribute('data-booking-id') !== openId) setOpenId(null)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [openId])

  const clearHold = () => { if (hold.current) { clearTimeout(hold.current); hold.current = null } }

  const down = (e: React.PointerEvent, id: string, cancellable: boolean) => {
    if (!cancellable) return
    start.current = { id, x: e.clientX, y: e.clientY, moved: false, opened: false }
    justOpened.current = false
    clearHold()
    hold.current = setTimeout(() => {
      if (start.current && !start.current.moved) { start.current.opened = true; justOpened.current = true; open(id); setDrag(null) }
    }, HOLD_MS)
  }
  const move = (e: React.PointerEvent, id: string) => {
    const s = start.current
    if (!s || s.id !== id) return
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    if (!s.moved && Math.abs(dx) < 6) return
    if (!s.moved && Math.abs(dy) > Math.abs(dx)) { clearHold(); start.current = null; return }
    s.moved = true; clearHold()
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    dragNow.current = { id, dx }
    setDrag({ id, dx })
  }
  const up = (b: BookingRow) => {
    const id = b.id
    clearHold()
    const s = start.current; start.current = null
    if (!s || s.id !== id) return
    const d = dragNow.current; dragNow.current = null
    if (s.moved && d?.id === id) {
      const base = openId === id ? -PANEL : 0
      const x = Math.max(-PANEL, Math.min(0, base + d.dx))
      if (x <= -OPEN_AT) { if (openId !== id) open(id) } else setOpenId(cur => (cur === id ? null : cur))
    } else if (!s.opened && openId === id && !justOpened.current) {
      setOpenId(null)    // a tap on an open row closes it
    } else if (!s.opened && !s.moved) tapped.current = id
    setDrag(null)
  }

  return (
    <div data-testid="booking-cards">
      {days.map(g => {
        const times: { at: string; rows: BookingRow[] }[] = []
        for (const r of g.rows) { const last = times[times.length - 1]; if (last && last.at === r.start_time) last.rows.push(r); else times.push({ at: r.start_time, rows: [r] }) }
        return (
          <section key={g.key} data-testid="booking-day" data-date={g.key} className="mb-6">
            {head(g.key, g.rows)}
            {times.map(t => (
              <div key={t.at} data-testid="booking-time">
                <div className="text-[14px] font-extrabold mt-3 mb-1.5 px-1" style={{ color: 'var(--text-primary)' }}>{fmtClock(t.at)}</div>
                <div className="rounded-[16px] overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                  {t.rows.map((b, k) => {
                    const cancellable = canCancel(b.status), m = marks(b)
                    const base = openId === b.id ? -PANEL : 0
                    const x = drag?.id === b.id ? Math.max(-PANEL, Math.min(0, base + drag.dx)) : base
                    return (
                      <div key={b.id} data-testid="booking-card" data-booking-id={b.id} data-status={b.status} data-open={openId === b.id ? 'yes' : 'no'} className="relative overflow-hidden" style={{ borderTop: k ? '1px solid var(--border)' : undefined }}>
                        {cancellable && (
                          <button type="button" data-testid="booking-cancel" aria-label={`Cancel the ${fmtClock(b.start_time)} booking for ${m.name}`} tabIndex={openId === b.id ? 0 : -1}
                            onClick={async () => { await onCancel(b.id); setOpenId(null) }} className="absolute top-0 right-0 bottom-0 flex items-center justify-center text-[13px] font-black text-white" style={{ width: PANEL, background: '#c4343a' }}>Cancel</button>
                        )}
                        <div className="relative flex items-center gap-3 px-3" data-testid="booking-face"
                          {...(cancellable ? { role: 'button', tabIndex: 0, 'aria-label': `${m.name}, ${b.courts?.name}, ${fmtClock(b.start_time)}${m.note ? `, ${m.note.text}` : ''}. Open the booking`, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(b) } } } : {})}
                          style={{ minHeight: 54, background: 'var(--bg-surface)', touchAction: 'pan-y', transform: `translateX(${x}px)`, transition: drag?.id === b.id ? 'none' : 'transform 180ms ease', userSelect: 'none', WebkitUserSelect: 'none' }}
                          onPointerDown={e => down(e, b.id, cancellable)} onPointerMove={e => move(e, b.id)} onPointerUp={() => up(b)} onClick={() => { if (tapped.current === b.id) onOpen(b); tapped.current = null }} onPointerCancel={() => { clearHold(); start.current = null; dragNow.current = null; setDrag(null) }}>
                          <span className="shrink-0 inline-flex items-center justify-center rounded-[10px] font-black text-white text-[16px]" aria-label={b.courts?.name ?? 'Court'} style={{ width: 34, height: 34, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }}>{courtNumber(b.courts?.name)}</span>
                          <span className="min-w-0 flex-1 text-[15px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{m.name}</span>
                          {m.note && <span className="shrink-0 inline-flex items-center gap-1.5 text-[12.5px] font-bold" style={{ color: 'var(--text-primary)' }} data-testid="booking-card-status"><Dot color={m.note.color} size={8} />{m.note.text}</span>}
                          {m.price && <span className="shrink-0 text-[13px] font-extrabold tabular-nums" style={{ color: 'var(--text-muted)', textDecoration: b.status === 'cancelled' ? 'line-through' : undefined }} data-testid="booking-card-amount">{m.price}</span>}
                          {cancellable && <span aria-hidden className="shrink-0 text-[19px]" style={{ color: 'var(--text-subtle)' }}>›</span>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </section>
        )
      })}
    </div>
  )
}
