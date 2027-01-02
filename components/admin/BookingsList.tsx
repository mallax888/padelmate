'use client'
// Bookings: who is coming, day by day. On a phone each time has its courts under it; on a computer every game is one
// line: when, which court, who, and whether it's paid. A tap opens the booking, where it can be moved or cancelled.
import { useState } from 'react'
import { fmtClock, fmtClockRange } from '@/lib/clock'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import { toMinutes, type WeekHours } from '@/lib/venue-hours'
import { formatDate } from '@/lib/utils'
import { plusDays } from '@/components/booking/CourtList'
import BookingRosterModal from '@/components/admin/BookingRosterModal'
import BookingCards from '@/components/admin/BookingCards'
import { BOARD_DOT, Dot } from '@/components/admin/BoardParts'
import { useMoveGame } from '@/components/admin/useMoveGame'
import { usePlace } from '@/lib/use-place'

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

export default function BookingsList({ rows, view, onView, bookings, courts, today, clubNow, week, showMoney, currency, openPlay, owing = {}, onCancel, onBoard }: {
  rows: BookingRow[]; view: View; onView: (v: View) => void
  /** Every booking at this club, for moving a game. */ bookings: BookingRow[]
  courts: { id: string; name: string; type?: string | null }[]; today: string; clubNow: number; week: WeekHours; showMoney: boolean; currency: CurrencyCode; openPlay: string[]
  /** How many friends still have a share to pay, by booking. */ owing?: Record<string, number>
  onCancel: (id: string) => Promise<boolean>; onBoard: (date: string) => void
}) {
  const [find, setFind] = usePlace('find', ''), [open, setOpen] = useState<BookingRow | null>(null)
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
  const empty = term ? `No ${view} bookings made by “${find.trim()}”.` : `No ${view} bookings at this club.`

  const games = (list: BookingRow[]) => list.filter(b => b.status !== 'blocked').length // blocked time isn't a game
  const head = (date: string, n: number) => (
    <div className="flex items-center gap-3 mb-1" data-testid="booking-day-head">
      <span className="shrink-0 rounded-[13px] flex flex-col items-center justify-center text-white leading-none" style={{ width: 46, height: 48, background: 'linear-gradient(150deg,#2f6fd6,#1c418f)' }} aria-hidden>
        <span className="text-[11.5px] font-extrabold">{day(date, { weekday: 'short' })}</span><span className="text-[19px] font-black mt-1">{day(date, { day: 'numeric' })}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-black leading-tight" style={{ color: 'var(--text-primary)' }}>{date === today ? 'Today' : date === plusDays(today, 1) ? 'Tomorrow' : formatDate(date)}</span>
        <span className="block text-[13px]" style={{ color: 'var(--text-muted)' }} data-testid="booking-day-count">{count(n, date)}</span>
      </span>
      {view !== 'cancelled' && <button type="button" onClick={() => onBoard(date)} data-testid="booking-day-board" className="shrink-0 text-[13.5px] font-extrabold whitespace-nowrap" style={{ minHeight: 44, color: 'var(--label-blue)' }}>See on Board ›</button>}
    </div>
  )
  // How it stands, for the line on a computer, where every game says so.
  const stands = (b: BookingRow): { text: string; color: string } | null => b.status === 'cancelled' ? null : marks(b).note && b.status !== 'confirmed' ? marks(b).note
    : owing[b.id] ? { text: `${owing[b.id]} to pay`, color: BOARD_DOT.owe } : marks(b).note ?? { text: 'Paid', color: BOARD_DOT.open }
  const columns = `grid items-center gap-x-3.5 ${showMoney ? 'grid-cols-[172px_86px_minmax(0,1fr)_60px_84px_96px_14px]' : 'grid-cols-[172px_92px_minmax(0,1fr)_60px_100px_14px]'}`
  const line = (b: BookingRow, k: number) => {
    const m = marks(b), at = stands(b), mins = endOf(b) - toMinutes(b.start_time), inside = (
      <>
        <span className="text-[15px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{fmtClockRange(b.start_time, b.end_time)}</span>
        <span className="text-[14px] font-extrabold truncate" style={{ color: 'var(--label-blue)' }}>{b.courts?.name ?? 'Court'}</span>
        <span className="flex items-center gap-2.5 min-w-0">
          <span aria-hidden className="shrink-0 rounded-full inline-flex items-center justify-center text-[11.5px] font-extrabold" style={{ width: 32, height: 32, ...(b.status === 'blocked' ? { background: 'var(--bg-raised)', color: 'var(--text-muted)' } : { background: 'linear-gradient(160deg,#2f6fd6,#2050ad)', color: '#fff' }) }}>
            {b.status === 'blocked' ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg> : initials(m.name)}</span>
          <span className="text-[14.5px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>{m.name}</span>
        </span>
        <span className="text-[13px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>{mins} min</span>
        {showMoney && <span className="text-[13.5px] font-extrabold text-right price-figure" style={{ color: 'var(--text-primary)', textDecoration: b.status === 'cancelled' ? 'line-through' : undefined }} data-testid={m.price ? 'booking-amount' : undefined}>{m.price}</span>}
        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold whitespace-nowrap" style={{ color: 'var(--text-primary)' }} data-testid="booking-status">{at && <><Dot color={at.color} size={8} />{at.text}</>}</span>
        <span aria-hidden className="text-[18px] leading-none" style={{ color: 'var(--text-muted)' }}>{canOpen(b) ? '›' : ''}</span>
      </>
    ), look = { className: `${columns} w-full text-left px-[18px]`, style: { minHeight: 54, borderTop: k ? '1px solid var(--border)' : undefined } as const, 'data-testid': 'booking-row', 'data-row-id': b.id }
    return canOpen(b) ? <button key={b.id} type="button" onClick={() => setOpen(b)} {...look} aria-label={`${m.name}, ${b.courts?.name}, ${fmtClock(b.start_time)}${at ? `, ${at.text}` : ''}. Open the booking`}>{inside}</button> : <div key={b.id} {...look}>{inside}</div>
  }
  const count = (n: number, date: string) => view === 'cancelled' ? `${n} cancelled` : `${n} ${n === 1 ? 'game' : 'games'}${view === 'upcoming' && date === today ? ' to come' : ''}`
  // The day beside its games on a computer. It opens that day on the Board; with room for a third line, it says so.
  const side = (date: string, list: BookingRow[]) => {
    const words = date === today ? 'Today' : date === plusDays(today, 1) ? 'Tomorrow' : formatDate(date), inside = (
      <>
        <span className="shrink-0 rounded-[13px] flex flex-col items-center justify-center text-white leading-none" style={{ width: 46, height: 48, background: 'linear-gradient(150deg,#2f6fd6,#1c418f)' }} aria-hidden>
          <span className="text-[11.5px] font-extrabold">{day(date, { weekday: 'short' })}</span><span className="text-[19px] font-black mt-1">{day(date, { day: 'numeric' })}</span>
        </span>
        <span className="min-w-0">
          <span className="block text-[16px] font-black leading-tight" style={{ color: 'var(--text-primary)' }}>{words}</span>
          <span className="block text-[13px]" style={{ color: 'var(--text-muted)' }} data-testid="booking-day-count">{count(games(list), date)}</span>
          {view !== 'cancelled' && list.length > 1 && <span className="block text-[13px] font-extrabold whitespace-nowrap mt-1.5" style={{ color: 'var(--label-blue)' }}>See on Board ›</span>}
        </span>
      </>
    ), look = 'flex items-start gap-3 text-left pt-[3px] self-start'
    return view === 'cancelled' ? <div className={look} data-testid="booking-day-head">{inside}</div>
      : <button type="button" onClick={() => onBoard(date)} className={look} data-testid="booking-day-board" title="See this day on the Board" aria-label={`${words}, ${count(games(list), date)}. See on the Board`}>{inside}</button>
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

      {/* A tablet or a narrow window gets the phone's cards: one line a game needs the room, or the names are cut. */}
      <div className="xl:hidden">
        <BookingCards days={days} marks={marks} head={(date, list) => head(date, games(list))} onOpen={setOpen} onCancel={onCancel} />
      </div>
      <div className="hidden xl:block space-y-3.5" data-testid="bookings-web">
        {days.map(g => (
          <section key={g.key} data-date={g.key} className="grid grid-cols-[176px_minmax(0,1fr)] gap-4">
            {side(g.key, g.rows)}
            <div className="rounded-[18px] overflow-hidden" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>{g.rows.map(line)}</div>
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
