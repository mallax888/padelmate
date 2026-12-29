'use client'
// Bookings: who is coming, day by day and time by time. On a phone each time has its courts under it; on a computer each
// time runs across the courts. A tap opens the booking, where it can be moved or cancelled.
import { useState } from 'react'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { dayHours, fromMinutes, toMinutes, type WeekHours } from '@/lib/venue-hours'
import { formatDate } from '@/lib/utils'
import { plusDays } from '@/components/booking/CourtList'
import BookingRosterModal from '@/components/admin/BookingRosterModal'
import BookingCards from '@/components/admin/BookingCards'
import { BOARD_DOT, Dot } from '@/components/admin/BoardParts'
import { useMoveGame } from '@/components/admin/useMoveGame'

export type BookingRow = {
  id: string; date: string; start_time: string; end_time: string; status: string; price_nzd: number; court_id: string; notes?: string | null
  profiles: { full_name: string | null } | null; courts: { name: string; venue_slug?: string | null } | null
}
export type View = 'upcoming' | 'past' | 'cancelled'
export type Marks = { name: string; note: { text: string; color: string } | null; price: string | null }

const day = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', ...o }).format(new Date(d + 'T12:00:00Z'))
const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase()
const endOf = (b: BookingRow) => { const s = toMinutes(b.start_time), e = toMinutes(b.end_time); return e > s ? e : 1440 }
const groupBy = <T,>(list: T[], key: (x: T) => string) => { const out: { key: string; rows: T[] }[] = []; for (const x of list) { const last = out[out.length - 1]; if (last && last.key === key(x)) last.rows.push(x); else out.push({ key: key(x), rows: [x] }) } return out }

export default function BookingsList({ rows, view, onView, bookings, courts, today, clubNow, week, showMoney, currency, openPlay, onCancel, onBoard }: {
  rows: BookingRow[]; view: View; onView: (v: View) => void
  /** Every booking at this club, to know which courts are free. */ bookings: BookingRow[]
  courts: { id: string; name: string; type?: string | null }[]; today: string; clubNow: number; week: WeekHours; showMoney: boolean; currency: CurrencyCode; openPlay: string[]
  onCancel: (id: string) => Promise<boolean>; onBoard: (date: string) => void
}) {
  const [find, setFind] = useState(''), [open, setOpen] = useState<BookingRow | null>(null)
  const move = useMoveGame({ bookings, courts, today, clubNow, week })
  const publicIds = new Set(openPlay), term = find.trim().toLowerCase()
  const shown = term ? rows.filter(b => b.status !== 'blocked' && (b.profiles?.full_name ?? '').toLowerCase().includes(term)) : rows
  // Day by day, time by time, and at each time the courts in their own order.
  const place = new Map(courts.map((c, k) => [c.id, k])), inOrder = (list: BookingRow[]) => groupBy(list, b => b.start_time).flatMap(t => [...t.rows].sort((a, b) => (place.get(a.court_id) ?? 99) - (place.get(b.court_id) ?? 99)))
  const days = groupBy(shown, b => b.date).map(d => ({ key: d.key, rows: inOrder(d.rows) }))
  // Only what needs saying: nothing at all for an ordinary paid game.
  const marks = (b: BookingRow): Marks => ({
    name: b.status === 'blocked' ? b.notes || 'Blocked' : b.profiles?.full_name ?? '—',
    note: b.status === 'blocked' ? { text: 'Blocked', color: BOARD_DOT.blocked } : b.status === 'pending' ? { text: 'Not paid', color: BOARD_DOT.owe } : publicIds.has(b.id) && b.status !== 'cancelled' ? { text: 'Open play', color: BOARD_DOT.open } : null,
    price: showMoney && b.price_nzd > 0 ? formatPrice(b.price_nzd, currency) : null,
  })
  const canOpen = (b: BookingRow) => b.status !== 'blocked' && b.status !== 'cancelled'
  // Free courts only mean something for games still to come, and not while looking for one person.
  const across = view !== 'cancelled' && !term
  const empty = term ? `No ${view} bookings made by “${find.trim()}”.` : `No ${view} bookings at this club.`

  const games = (list: BookingRow[]) => list.filter(b => b.status !== 'blocked').length // blocked time isn't a game
  const head = (date: string, n: number) => (
    <div className="flex items-center gap-3 mb-1" data-testid="booking-day-head">
      <span className="shrink-0 rounded-[13px] flex flex-col items-center justify-center text-white leading-none" style={{ width: 46, height: 48, background: 'linear-gradient(150deg,#2f6fd6,#1c418f)' }} aria-hidden>
        <span className="text-[10px] font-extrabold uppercase">{day(date, { weekday: 'short' })}</span><span className="text-[19px] font-black mt-1">{day(date, { day: 'numeric' })}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-black leading-tight" style={{ color: 'var(--text-primary)' }}>{date === today ? 'Today' : date === plusDays(today, 1) ? 'Tomorrow' : formatDate(date)}</span>
        <span className="block text-[13px]" style={{ color: 'var(--text-muted)' }} data-testid="booking-day-count">{view === 'cancelled' ? `${n} cancelled` : `${n} ${n === 1 ? 'game' : 'games'}${view === 'upcoming' && date === today ? ' to come' : ''}`}</span>
      </span>
      {view !== 'cancelled' && <button type="button" onClick={() => onBoard(date)} data-testid="booking-day-board" className="shrink-0 text-[13.5px] font-extrabold whitespace-nowrap" style={{ minHeight: 44, color: 'var(--label-blue)' }}>See on Board ›</button>}
    </div>
  )
  const cell = 'rounded-[14px] flex items-center gap-2.5 px-3 text-left min-w-0 w-full'
  const card = (b: BookingRow, withCourt: boolean) => {
    const m = marks(b), inside = (
      <>
        {withCourt ? <span className="shrink-0 rounded-[10px] inline-flex items-center justify-center text-[15px] font-black text-white" style={{ width: 34, height: 34, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)' }} aria-label={b.courts?.name}>{b.courts?.name.match(/\d+/)?.[0] ?? (b.courts?.name ?? '?').slice(0, 1)}</span>
          : b.status !== 'blocked' && <span aria-hidden className="shrink-0 rounded-full inline-flex items-center justify-center text-[12px] font-extrabold text-white" style={{ width: 34, height: 34, background: 'linear-gradient(160deg,#2f6fd6,#2050ad)' }}>{initials(m.name)}</span>}
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{m.name}</span>
          {(m.note || m.price) && <span className="flex items-center gap-1.5 text-[12.5px] font-bold whitespace-nowrap" style={{ color: 'var(--text-muted)' }} data-testid="booking-status">{m.note && <Dot color={m.note.color} size={8} />}{m.note?.text}{m.price && <span data-testid="booking-amount" style={{ textDecoration: b.status === 'cancelled' ? 'line-through' : undefined }}>{m.price}</span>}</span>}
        </span>
      </>
    ), look = { minHeight: 58, background: 'var(--bg-surface)', border: '1px solid var(--border)' }
    return canOpen(b) ? <button key={b.id} type="button" onClick={() => setOpen(b)} className={cell} style={look} data-testid="booking-row" data-row-id={b.id} aria-label={`${m.name}, ${b.courts?.name}, ${fmtClock(b.start_time)}. Open the booking`}>{inside}</button>
      : <div key={b.id} className={cell} style={look} data-testid="booking-row" data-row-id={b.id}>{inside}</div>
  }
  // A court nobody has starting at that time: free (and until when, if that's soon), taken by an earlier game, or shut.
  const gap = (date: string, court: string, at: number) => {
    const same = bookings.filter(b => b.date === date && b.court_id === court && b.status !== 'cancelled'), on = same.find(b => toMinutes(b.start_time) < at && endOf(b) > at)
    if (on) return `${on.status === 'blocked' ? 'Blocked' : 'Booked'} until ${fmtClock(fromMinutes(endOf(on)))}`
    const h = dayHours(week, date)
    if (view !== 'upcoming' || !h || (date === today && at <= clubNow)) return ''
    const next = Math.min(toMinutes(h.close), ...same.map(b => toMinutes(b.start_time)).filter(s => s > at))
    return next - at < 60 ? `Free until ${fmtClock(fromMinutes(next))}` : 'Free'
  }

  return (
    <div>
      <div className="flex flex-col md:flex-row md:items-center gap-2.5 mb-4">
        <label className="relative block md:w-[260px]">
          <span className="sr-only">Find a booking by the name of who made it</span>
          <span aria-hidden className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-subtle)' }}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg></span>
          <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Find who booked" className="input w-full" style={{ paddingLeft: 40, minHeight: 46, borderRadius: 14 }} data-testid="bookings-find" />
        </label>
        <div className="flex gap-1 rounded-[14px] p-1 md:ml-auto" style={{ background: 'var(--bg-raised)' }} role="radiogroup" aria-label="Which bookings" data-testid="bookings-view">
          {(['upcoming', 'past', 'cancelled'] as const).map(v => (
            <button key={v} type="button" role="radio" aria-checked={view === v} data-testid={`bookings-view-${v}`} data-on={view === v ? 'true' : undefined} onClick={() => onView(v)} className="wh-seg flex-1 md:flex-none px-3 sm:px-5 rounded-[11px] text-[13.5px] font-bold capitalize" style={{ minHeight: 38, color: view === v ? undefined : 'var(--text-muted)' }}>{v}</button>
          ))}
        </div>
      </div>

      {days.length === 0 && <div className="rounded-[18px] px-4 py-9 text-center text-sm" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-muted)' }} data-testid="bookings-empty">{empty}</div>}

      <div className="md:hidden">
        <BookingCards days={days} marks={marks} head={(date, list) => head(date, games(list))} onOpen={setOpen} onCancel={onCancel} />
      </div>
      <div className="hidden md:block space-y-7" data-testid="bookings-web">
        {days.map(g => (
          <section key={g.key} data-date={g.key}>
            {head(g.key, games(g.rows))}
            {across ? (
              <div className="overflow-x-auto">
                <div className="grid gap-2" style={{ gridTemplateColumns: `76px repeat(${courts.length}, minmax(${courts.length > 4 ? 160 : 0}px, 1fr))` }}>
                  <span />{courts.map(c => <span key={c.id} className="text-[12px] font-bold px-1 pt-1 truncate" style={{ color: 'var(--text-muted)' }}>{c.name}</span>)}
                  {groupBy(g.rows, b => b.start_time).map(t => [
                    <span key={t.key} className="self-center text-[14px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{fmtClock(t.key)}</span>,
                    ...courts.map(c => { const b = t.rows.find(x => x.court_id === c.id); return b ? card(b, false) : <span key={`${t.key}-${c.id}`} data-testid="booking-gap" className="rounded-[14px] flex items-center justify-center text-center text-[12.5px] px-1" style={{ minHeight: 58, border: '1px dashed var(--border)', color: 'var(--text-subtle)' }}>{gap(g.key, c.id, toMinutes(t.key))}</span> }),
                  ])}
                </div>
              </div>
            ) : groupBy(g.rows, b => b.start_time).map(t => (
              <div key={t.key} className="flex gap-2 mt-2">
                <span className="w-[76px] shrink-0 pt-[19px] text-[14px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{fmtClock(t.key)}</span>
                <div className="flex-1 grid grid-cols-2 xl:grid-cols-3 gap-2">{t.rows.map(b => card(b, true))}</div>
              </div>
            ))}
          </section>
        ))}
      </div>

      {open && (
        <BookingRosterModal bookingId={open.id} title={`${open.courts?.name ?? 'Court'} · ${fmtClockRange(open.start_time, open.end_time)}`} subtitle={`${formatDate(open.date)} · ${publicIds.has(open.id) ? 'Open play' : 'Regular booking'}`} currency={currency} everywhere
          onClose={() => setOpen(null)} onMove={move.canMove(open.id) ? () => { move.start(open.id); setOpen(null) } : undefined} onCancel={async () => { if (await onCancel(open.id)) setOpen(null) }} />
      )}
      {move.sheet}
    </div>
  )
}
