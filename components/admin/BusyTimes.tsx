'use client'
// How full the courts are, hour by hour, and what to do about the empty ones. Everything else (who owes, who is
// waiting, the members, week by week) is one row that opens.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Sheet from '@/components/ui/Sheet'
import OfferSheet from '@/components/admin/OfferSheet'
import { FillAllSheet, OffersSent, WaitingList, WhoOwes } from '@/components/admin/MoneyDemand'
import { Box, CARD, DateSquare, Facts, FULL, Head, LIME, More, OpenRow, Tile } from '@/components/admin/ReportParts'
import { busiestHour, busyTimes, cellOf, inDateOrder, timesToFill, versus, type BusyMember, type ToFill } from '@/lib/busy-times'
import { fmtHour, fmtShortRange } from '@/lib/clock'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { computeEmptyCourtTime, splitOverdueShares, type BookingLite, type CourtLite, type UnpaidShareRow } from '@/lib/money-demand'
import type { NBooking, NSplit } from '@/lib/numbers'
import { MAX_ACTIVE_PER_CLUB, MIN_LEAD_HOURS } from '@/lib/offer-rules'
import type { OfferRow } from '@/lib/offers'
import type { DateRange } from '@/lib/report-rules'
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'
import { weekBounds, type WeekHours } from '@/lib/venue-hours'
import type { WaitDemand } from '@/lib/waitlist-rules'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], LONG = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']
const EMPTY = 'color-mix(in srgb, var(--text-subtle) 20%, var(--bg-surface))'
const shade = (pct: number) => (pct <= 0 ? EMPTY : `color-mix(in srgb, ${FULL} ${Math.round(12 + pct * 0.88)}%, ${EMPTY})`)
const hourWord = (h: number) => (h === 12 ? 'noon' : fmtHour(`${String(h % 24).padStart(2, '0')}:00`))
const muted = { color: 'var(--text-muted)' } as const, main = { color: 'var(--text-primary)' } as const

export type BusyProps = {
  venueSlug: string; week: WeekHours | null; courts: (CourtLite & { is_active?: boolean | null; name: string })[]; members: BusyMember[]; today: string; range: DateRange; before: DateRange
  /** Every booking the period and the one before need. */ history: NBooking[]; splits: NSplit[]; /** What's booked ahead, for the empty times. */ bookings: BookingLite[]
  unpaidShares: UnpaidShareRow[]; waitDemand: WaitDemand | null; /** null: offers aren't switched on, so no Fill it. */ offers: OfferRow[] | null
}

export default function BusyTimes({ venueSlug, week, courts, members, today, range, before, history, splits, bookings, unpaidShares, waitDemand, offers }: BusyProps) {
  const router = useRouter(), currency = currencyForVenueSlug(venueSlug), money = (n: number) => formatPrice(n, currency).replace(/\.00$/, ''), tz = timezoneForVenueSlug(venueSlug)
  const [open, setOpen] = useState<string | null>(null), [fill, setFill] = useState<{ date: string; from: string; to: string } | null>(null), [picked, setPicked] = useState<{ day: number; k: number } | null>(null)
  // The time now only exists in the browser: reading it while the server draws the page would give a different answer.
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 5 * 60 * 1000); return () => clearInterval(t) }, [])
  // A link to who owes (…#unpaid-shares, from Money and Today) opens that list.
  useEffect(() => { const go = () => { if (window.location.hash === '#unpaid-shares') setOpen('owes') }; go(); window.addEventListener('hashchange', go); return () => window.removeEventListener('hashchange', go) }, [])

  const active = useMemo(() => courts.filter(c => c.is_active !== false), [courts])
  const b = useMemo(() => busyTimes({ bookings: history, splits, members, courts: active, week, today, range, before }), [history, splits, members, active, week, today, range.from, range.to, before.from]) // eslint-disable-line react-hooks/exhaustive-deps
  const wb = weekBounds(week), bounds = { from: `${String(wb.firstHour).padStart(2, '0')}:00`, to: `${String(Math.min(wb.lastHour, 24)).padStart(2, '0')}:00` }
  const ahead = now === null ? null : computeEmptyCourtTime(active, bookings, venueSlug, now, 7, week)
  const tooSoon = (s: { date: string; from: string }) => venueInstant(s.date, `${s.from}:00`, tz).getTime() - (now ?? 0) < MIN_LEAD_HOURS * 3600 * 1000
  const best = ahead ? timesToFill(ahead.slots, b, tooSoon, 12) : [], top = inDateOrder(best.slice(0, 3)), ring = new Set(top.map(cellOf))
  const live = (offers ?? []).filter(o => !o.ended && o.status === 'active').length, fillable = best.filter(s => !s.soon).slice(0, 5), canFill = offers ? Math.max(0, Math.min(fillable.length, MAX_ACTIVE_PER_CLUB - live)) : 0
  const owes = now === null ? null : splitOverdueShares(unpaidShares, venueSlug, now)
  const full = (v: number, n: number) => (v === 0 && n > 0 ? 'under 1%' : `${v}%`)
  const peak = busiestHour(b), shown = picked ? { day: picked.day, hour: b.hours[picked.k], pct: b.heat[picked.day][picked.k] } : null
  const line = shown ? <><b style={main}>{LONG[shown.day]} {hourWord(shown.hour)}</b>: {shown.pct === null ? 'closed' : `${shown.pct}% full`}</> : peak ? <><b style={main}>Busiest</b>: {LONG[peak.day]} {hourWord(peak.hour)}, {peak.pct}% full</> : 'Nothing played in these dates yet.'
  const shut = b.heat.some(r => r.some(p => p === null)), maxTrend = Math.max(1, ...b.trend.map(t => t.bookings)), latest = b.trend[b.trend.length - 1]

  const slot = (s: ToFill, usual = false) => (
    <div key={`${s.date}-${s.from}`} className="flex items-center gap-3 px-3.5 py-2.5" data-testid="best-slot-row">
      <DateSquare date={s.date} />
      <span className="flex-1 min-w-0"><span className="block text-[15.5px] font-extrabold" style={main}>{fmtShortRange(s.from, s.to)}</span>
        <span className="block text-[12.5px] leading-snug" style={muted} data-testid="slot-potential">{s.empty} {s.empty === 1 ? 'court' : 'courts'} free, {money(s.potential)}</span>
        {usual && <span className="block text-[12.5px] leading-snug" style={muted}>{s.usual === 0 ? 'Usually empty' : `Usually ${s.usual}% full`}</span>}</span>
      {offers && (s.soon ? <span className="text-[12px] font-bold text-right leading-tight" style={{ ...muted, width: 74 }} data-testid="too-soon">Too soon to offer</span>
        : <button type="button" onClick={() => { setOpen(null); setFill({ date: s.date, from: s.from, to: s.to }) }} data-testid="fill-it" className="shrink-0 rounded-[12px] px-3.5 text-[13.5px] font-extrabold whitespace-nowrap" style={{ ...LIME, minHeight: 44 }}>Fill it</button>)}
    </div>
  )
  return (
    <div className="grid gap-x-6 lg:grid-cols-[1.15fr_1fr]">
      <section className="flex flex-col">
        <div className="grid grid-cols-3 gap-2" data-testid="kpis">
          <Tile testId="busy-full" label="Courts full" value={full(b.full.value, b.bookings.value)} note={versus(b.full, true)} />
          <Tile testId="busy-bookings" label="Bookings" value={b.bookings.value.toLocaleString('en-NZ')} note={versus(b.bookings)} />
          <Tile testId="busy-players" label="Players" value={b.players.value.toLocaleString('en-NZ')} note={versus(b.players)} />
        </div>
        <Head>How full, hour by hour</Head>
        <div className="rounded-[18px] p-3.5 lg:flex-1" style={CARD} data-testid="heat">
          {/* One tap anywhere on the picture reads out that hour; the squares themselves are too small to be buttons. */}
          <div className="grid items-center gap-[3px]" style={{ gridTemplateColumns: '42px repeat(7, minmax(0, 1fr))' }} role="img" aria-label={`How full the courts were by day and hour. ${peak ? `Busiest: ${LONG[peak.day]} ${hourWord(peak.hour)}, ${peak.pct}% full.` : ''}`}
            onClick={e => { const d = (e.target as HTMLElement).dataset; if (d.day) setPicked({ day: Number(d.day), k: Number(d.k) }) }}>
            <span />{DAYS.map(d => <span key={d} className="text-center text-[11.5px] font-extrabold pb-1" style={muted}>{d}</span>)}
            {b.hours.map((h, k) => [
              <span key={`h${h}`} className="text-[11px] font-bold whitespace-nowrap" style={muted}>{hourWord(h)}</span>,
              ...DAYS.map((_, day) => {
                const pct = b.heat[day][k], on = picked?.day === day && picked.k === k, first = ring.has(`${day}-${h}`)
                return <span key={`${day}-${h}`} data-testid="heat-cell" data-day={day} data-k={k} data-hour={h} data-pct={pct ?? 'closed'} data-fill={first ? 'yes' : undefined} title={`${LONG[day]} ${hourWord(h)}: ${pct === null ? 'closed' : `${pct}% full`}`}
                  className="rounded-[5px] h-[20px] lg:h-[22px] cursor-pointer" style={{ background: pct === null ? 'transparent' : shade(pct), border: pct === null ? '1px dashed var(--border)' : undefined, boxShadow: on ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--text-primary)' : first ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--lime-text)' : undefined, position: on || first ? 'relative' : undefined, zIndex: on ? 3 : first ? 2 : undefined }} />
              }),
            ])}
          </div>
          <p className="text-[13px] mt-3" style={muted} data-testid="heat-line" aria-live="polite">{line}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-[12px] font-bold" style={muted}>
            <span className="inline-flex items-center gap-1">Empty {[0, 25, 50, 75, 100].map(v => <i key={v} aria-hidden style={{ width: 16, height: 12, borderRadius: 4, background: shade(v) }} />)} Full</span>
            {shut && <span className="inline-flex items-center gap-1.5"><i aria-hidden style={{ width: 16, height: 12, borderRadius: 4, border: '1px dashed var(--text-subtle)' }} />Closed</span>}
            {ring.size > 0 && <span className="inline-flex items-center gap-1.5"><i aria-hidden style={{ width: 16, height: 12, borderRadius: 4, border: '2px solid var(--lime-text)' }} />Fill these first</span>}
          </div>
        </div>
      </section>

      <section className="lg:-mt-5 flex flex-col">
        <Head right={best.length > 3 && <More onClick={() => setOpen('fill')} testId="see-all-fill">See all {best.length}</More>}>Fill these first</Head>
        <Box testId="best-slots">
          {ahead === null ? <p className="text-[14px] px-4 py-5" style={muted}>Loading…</p>
            : active.length === 0 ? <p className="text-[14px] px-4 py-5" style={muted}>No courts yet. Add them in Club settings and the times worth filling show here.</p>
              : top.length === 0 ? <p className="text-[14px] px-4 py-5" style={muted}>Nothing left to sell in the next 7 days.</p> : top.map(s => slot(s))}
        </Box>
        <Head>People and money</Head>
        <Box testId="busy-more" grow>
          <OpenRow testId="row-owes" icon="tag" title="Who owes you" owed={!!owes && owes.overdueTotal + owes.notDueTotal > 0} onClick={() => setOpen('owes')}
            value={!owes ? '' : owes.overdueTotal > 0 ? `${money(owes.overdueTotal)} overdue` : owes.notDueTotal > 0 ? `${money(owes.notDueTotal)}, not due yet` : 'Nothing'} />
          {offers && offers.length > 0 && <OpenRow testId="row-offers" icon="bolt" title="Offers you’ve sent" value={live > 0 ? `${live} open` : 'None open'} onClick={() => setOpen('offers')} />}
          {waitDemand && <OpenRow testId="row-waiting" icon="hourglass" title="Waiting for a full time" value={waitDemand.total === 0 ? 'Nobody' : `${waitDemand.total}`} onClick={() => setOpen('waiting')} />}
          <OpenRow testId="row-members" icon="people" title="Members" value={b.drifting.length === 0 ? 'Nobody drifting' : `${b.drifting.length} drifting away`} onClick={() => setOpen('members')} />
          <OpenRow testId="row-weeks" icon="trend" title={range.days <= 7 ? 'Bookings each day' : 'Bookings each week'} value={latest ? `${latest.bookings} ${latest.label === 'This week' ? 'this week' : 'last'}` : ''} onClick={() => setOpen('weeks')} />
        </Box>
      </section>

      {open === 'fill' && ahead && (
        <Sheet label="Next 7 days" title="Times worth filling" sub="The most worth filling first: what the free courts could earn, less what usually sells by itself." cancelText="Close" onClose={() => setOpen(null)} testId="fill-sheet"
          action={canFill > 1 ? `Offer the best ${canFill}` : undefined} onAction={() => setOpen('fillall')}>
          <Facts items={[{ label: 'Still to sell', value: money(ahead.potential), id: 'slots-total' }, { label: 'Empty hours', value: ahead.emptyHours.toLocaleString('en-NZ'), id: 'slots-empty' }, { label: 'Booked', value: `${ahead.peak.sellable + ahead.quiet.sellable > 0 ? Math.round((1 - ahead.emptyHours / (ahead.peak.sellable + ahead.quiet.sellable)) * 100) : 0}%`, id: 'slots-booked' }]} />
          <div className="mt-3"><Box>{best.map(s => slot(s, true))}</Box></div>
          {!week && <p className="text-[12.5px] mt-3" style={muted}>Within 7 am to 10 pm, until you set your opening hours.</p>}
        </Sheet>
      )}
      {open === 'fillall' && <FillAllSheet venueSlug={venueSlug} slots={fillable.slice(0, canFill)} onClose={() => setOpen(null)} onSent={() => { setOpen(null); router.refresh() }} />}
      {open === 'owes' && now !== null && <Sheet label="Unpaid shares" title="Who owes you" cancelText="Close" onClose={() => setOpen(null)} testId="owes-sheet"><div className="mt-3"><WhoOwes venueSlug={venueSlug} rows={unpaidShares} now={now} currency={currency} /></div></Sheet>}
      {open === 'offers' && offers && <Sheet label="Offers" title="Offers you’ve sent" cancelText="Close" onClose={() => setOpen(null)} testId="offers-sheet"><OffersSent offers={offers} currency={currency} today={today} onChanged={() => router.refresh()} onFill={s => { setOpen(null); setFill(s) }} /></Sheet>}
      {open === 'waiting' && waitDemand && <Sheet label="Last 14 days" title="Waiting for a full time" cancelText="Close" onClose={() => setOpen(null)} testId="waiting-sheet"><WaitingList demand={waitDemand} /></Sheet>}
      {open === 'members' && (
        <Sheet label="Members" title="Are they staying?" cancelText="Close" onClose={() => setOpen(null)} testId="members-sheet">
          <Facts items={[{ label: 'New in these dates', value: String(b.newMembers.value), id: 'members-new' }, { label: 'On a plan now', value: String(b.activeMembers), id: 'members-active' }, { label: 'Still playing', value: b.retention === null ? '—' : `${b.retention}%`, id: 'members-stay' }]} />
          <p className="text-[12.5px] mt-2 px-0.5" style={muted}>{b.retention === null ? 'Still playing shows once people have been with you for 60 days.' : 'Still playing: people who joined 60 or more days ago and booked in the last 30.'}</p>
          <Head>Drifting away</Head>
          {b.drifting.length === 0 ? <p className="text-[14px] px-1" style={muted}>Nobody. Everyone has booked in the last 30 days.</p> : (
            <Box testId="drifting">{b.drifting.slice(0, 20).map(m => <div key={m.id} className="flex items-center justify-between gap-3 px-3.5 py-3"><span className="min-w-0 text-[14.5px] font-bold truncate" style={main}>{m.name}</span><span className="shrink-0 text-[13px] font-semibold" style={muted}>{m.daysSince === null ? 'Not lately' : `${m.daysSince} days ago`}</span></div>)}</Box>
          )}
          {b.drifting.length > 20 && <p className="text-[12.5px] mt-2 px-1" style={muted}>And {b.drifting.length - 20} more, on the Players page.</p>}
        </Sheet>
      )}
      {open === 'weeks' && (
        <Sheet label="Bookings" title={range.days <= 7 ? 'Day by day' : 'Week by week'} cancelText="Close" onClose={() => setOpen(null)} testId="weeks-sheet">
          <div className="space-y-2.5 mt-4" data-testid="trend">
            {b.trend.map((t, i) => (
              <div key={i} className="flex items-center gap-3"><span className="shrink-0 text-[13px] font-bold" style={{ width: 74, ...muted }}>{t.label === 'This week' ? t.label : range.days <= 7 ? t.label : `To ${t.label}`}</span>
                <span className="flex-1 rounded-full overflow-hidden" style={{ height: 14, background: EMPTY }}><span className="block h-full rounded-full" style={{ width: `${(t.bookings / maxTrend) * 100}%`, background: FULL }} /></span>
                <b className="shrink-0 text-right text-[14px]" style={{ width: 36, ...main }}>{t.bookings}</b></div>
            ))}
          </div>
        </Sheet>
      )}
      {fill && <OfferSheet venueSlug={venueSlug} date={fill.date} from={fill.from} to={fill.to} bounds={bounds} onClose={() => setFill(null)} onSent={() => { setFill(null); router.refresh() }} />}
    </div>
  )
}
