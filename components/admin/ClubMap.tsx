'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import OfferSheet from '@/components/admin/OfferSheet'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import type { CourtDay, CourtDayCell, CourtDayRow } from '@/lib/court-day'
import { fmtClockRange, fmtMinutes } from '@/lib/clock'
import { clock12, comparison, courtAt, initialsOf, slotChips, type MapBooking } from '@/lib/club-map'
import { MIN_LEAD_HOURS } from '@/lib/offer-rules'
import MoneyBubble from '@/components/ui/MoneyBubble'
import { DayStrip, GlowRing, Hours } from '@/components/admin/CourtMoney'
import type { CourtRevenueRow } from '@/lib/court-revenue'
import { GridIcon, LockIcon } from '@/components/ui/Icons'

// The court as a blue tile: COURT over the number (a named court keeps its name). The text reads "Court 3" to a screen reader.
export function CourtBadge({ name, testId = 'court-name' }: { name: string; testId?: string }) {
  const m = /^Court\s+(\d+)$/i.exec(name.trim())
  return (
    <span data-testid={testId} aria-label={name} className="inline-flex flex-col items-center justify-center text-white shrink-0" style={{ minWidth: 52, height: 46, padding: m ? 0 : '0 10px', borderRadius: 14, background: 'linear-gradient(160deg,#3a73dc,#1d3f8d)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 6px 14px rgba(11,30,74,0.35)', lineHeight: 1 }}>
      {m ? (<><span style={{ fontSize: 8, letterSpacing: '0.12em', fontWeight: 800, marginBottom: 3 }}>COURT</span><span style={{ fontSize: 20, fontWeight: 800 }}>{m[1]}</span></>) : <span style={{ fontSize: 12, fontWeight: 800 }}>{name}</span>}
    </span>
  )
}

// "Your club right now": one calm tile per court, who is on it, what is left to sell, and a thin strip for the
// rest of the day. A slider moves the whole map to any time of day. Tap a court for its briefing (a panel under
// the map on a computer, a sheet on a phone).
type CourtProp = { id: string; name: string; row: CourtDayRow; today: number; lastWeek: number }
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const money = (n: number, c: CurrencyCode) => formatPrice(n, c)

function cellStyle(c: CourtDayCell): React.CSSProperties {
  if (c.state === 'booked') return { background: 'var(--brand-primary)', opacity: c.past ? 0.38 : 1 }
  if (c.state === 'blocked') return { background: 'var(--brand-crimson-muted)', border: '1px solid var(--brand-crimson)', opacity: c.past ? 0.55 : 1 }
  return { background: 'var(--bg-raised)', opacity: c.past ? 0.5 : 1 }
}

function Avatars({ people }: { people: string[] }) {
  return (
    <span className="flex shrink-0" aria-hidden>
      {people.slice(0, 4).map((p, i) => (
        <span key={i} className="inline-flex items-center justify-center rounded-full text-[10px] font-black"
          style={{ width: 30, height: 30, marginLeft: i === 0 ? 0 : -7, background: 'var(--bg-surface)', color: 'var(--brand-primary-text)', border: '2px solid var(--brand-primary-muted)',
            boxShadow: i === 0 ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--brand-yellow)' : '0 0 0 2px var(--bg-surface)' }}>{initialsOf(p)}</span>
      ))}
    </span>
  )
}

const tone = {
  playing: { bg: 'var(--brand-primary-muted)', border: 'var(--brand-primary)', text: 'var(--brand-primary-text)' },
  free: { bg: 'var(--brand-green-muted)', border: 'var(--brand-green)', text: 'var(--brand-green)' },
  blocked: { bg: 'var(--brand-crimson-muted)', border: 'var(--brand-crimson)', text: 'var(--brand-crimson)' },
} as const

export default function ClubMap({ venueSlug, date, courts, day, bookings, nowMinutes, currency, showMoney, offersOn, bounds, boardHref, weekdayShort, bookingsToday, bookingsLastWeek, takings, fill, aside, yesterday, stillToPlay, bookedPct, unpaidChase, revenueByCourt, dayTotals }: {
  venueSlug: string; date: string; courts: CourtProp[]; day: CourtDay; bookings: MapBooking[]; nowMinutes: number
  currency: CurrencyCode; showMoney: boolean; offersOn: boolean; bounds: { from: string; to: string } | null; boardHref: string
  weekdayShort: string; bookingsToday: number; bookingsLastWeek: number; takings: number
  fill: React.ReactNode
  // the cards that sit beside the big blue card on a computer (Needs attention, Next up), and the Yesterday line inside it
  aside: React.ReactNode; yesterday: React.ReactNode; stillToPlay: number; bookedPct: number | null; unpaidChase: number | null
  // owners only: what each court has taken today against what it could take, hour by hour, drawn on its card
  revenueByCourt?: Record<string, CourtRevenueRow> | null
  // owners only: the whole day in money, the same totals the court cards add up to (every booking, every hour on sale)
  dayTotals?: { booked: number; possible: number } | null
}) {
  const router = useRouter()
  // The time on show. Until someone moves the slider it simply follows the clock, so when the page refreshes itself each
  // minute it stays on "now" instead of being left on the minute it first opened.
  const [picked, setPicked] = useState<number | null>(null)
  const at = picked ?? nowMinutes
  const setAt = (m: number) => setPicked(m === nowMinutes ? null : m)
  const [sel, setSel] = useState<string | null>(null)
  const [offer, setOffer] = useState<{ from: string; to: string } | null>(null)
  const [sent, setSent] = useState<string[]>([])
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const n = day.endHour - day.firstHour
  const isNow = at === nowMinutes
  const states = useMemo(() => new Map(courts.map(c => [c.id, courtAt(bookings, c.id, at)])), [courts, bookings, at])
  const playing = courts.filter(c => states.get(c.id)?.state === 'playing').length
  const free = courts.filter(c => states.get(c.id)?.state === 'free').length
  const chips = slotChips(nowMinutes, day.firstHour, day.endHour)
  const [graph, setGraph] = useState(false) // owners: each court's day as hour columns instead of the ring and strip
  const maxFee = Math.max(0, ...Object.values(revenueByCourt ?? {}).flatMap(r => r.hours.map(h => h.fee)))
  const potential = takings + day.openValue
  const selected = courts.find(c => c.id === sel) ?? null
  const none = day.openNow === 0
  // Nothing more can start today: "Booked" while the last games are still on, "Courts closed" once every court is empty.
  const closedWord = playing > 0 ? 'Booked' : 'Courts closed'
  // "38 hours free", "Book today - across 4 courts": the courts explain how one day can have 38 hours.
  const hoursFree = `${day.openNow === 1 ? 'hour' : 'hours'} free`, withSpace = day.rows.filter(x => x.openNow > 0).length
  const summary = none ? (day.finished ? closedWord : 'Sold out from now') : `${day.openNow} ${hoursFree} from now${showMoney && day.openValue > 0 ? ` · ${money(day.openValue, currency)} still to win` : ''}`

  // A ring showing how full this court is today (and, for owners, against what it could earn). On a phone it sits at the bottom of the card, where there is room.
  const ringEl = (c: CourtProp, cls: string) => {
    const rv = revenueByCourt?.[c.id]; const pct = rv ? rv.pct : c.row.pct
    if (pct === null || pct === undefined) return null
    return <span aria-hidden data-testid="court-ring" className={`${cls} shrink-0 items-center justify-center rounded-full`} style={{ width: 46, height: 46, background: `conic-gradient(#1f9a5f ${pct * 3.6}deg, var(--board-cell) 0)` }}><span className="inline-flex items-center justify-center rounded-full text-[12px] font-black" style={{ width: 34, height: 34, background: 'var(--bg-surface)', color: 'var(--text-primary)' }}>{pct}%</span></span>
  }

  // A court's briefing (Day agenda): a ring for how full it is today and its two numbers, then the rest of the day as a
  // list, like a calendar: games as blue cards, open stretches as dashed rows with the one thing worth doing about them.
  const briefing = ({ c, testid }: { c: CourtProp; testid: string }) => {
    const sfx = testid.endsWith('-m') ? '-m' : '' // the computer panel and the phone sheet both exist in the page, so their test ids differ
    const st = states.get(c.id)!
    const r = c.row
    const pct = r.pct ?? 0
    const statusLine = st.state === 'playing' ? `${st.who ?? 'A booking'} until ${fmtMinutes(st.until!)}` : st.state === 'blocked' ? `Blocked until ${fmtMinutes(st.until!)}` : st.next ? `Next game ${fmtMinutes(st.next.start)}${st.next.who ? ` · ${st.next.who}` : ''}` : 'Nothing more today'
    const statusWord = st.state === 'playing' ? (isNow ? 'Playing now' : 'Playing') : st.state === 'blocked' ? 'Blocked' : isNow ? 'Free now' : 'Free'
    // What's left of the day from the time on show: games and blocks still to finish, and the stretches still on sale.
    type Item = { at: number; kind: 'game' | 'block' | 'open'; b?: MapBooking; g?: (typeof r.openRanges)[number] }
    const mins = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10)
    const items: Item[] = [
      ...bookings.filter(b => b.courtId === c.id && b.status !== 'cancelled' && b.end > at).map(b => ({ at: b.start, kind: (b.status === 'blocked' ? 'block' : 'game') as Item['kind'], b })),
      ...r.openRanges.filter(g => mins(g.to) > at).map(g => ({ at: mins(g.from), kind: 'open' as const, g })),
    ].sort((a, b) => a.at - b.at)
    const allOpen = !!expanded[c.id]
    const shown = allOpen ? items : items.slice(0, 5)
    const ring = (() => { const rad = 40, circ = 2 * Math.PI * rad; return (
      <svg width="104" height="104" viewBox="0 0 104 104" className="shrink-0" role="img" aria-label={`${pct}% of today's hours booked`} data-testid={`court-pct${sfx}`}>
        <circle cx="52" cy="52" r={rad} fill="none" stroke="var(--board-cell, var(--bg-raised))" strokeWidth="11" />
        {pct > 0 && <circle cx="52" cy="52" r={rad} fill="none" stroke="var(--brand-primary)" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${(circ * Math.min(pct, 100)) / 100} ${circ}`} transform="rotate(-90 52 52)" />}
        <text x="52" y="55" textAnchor="middle" fontSize="23" fontWeight="900" fill="var(--text-primary)">{pct}%</text>
        <text x="52" y="71" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="var(--text-muted)">booked</text>
      </svg>) })()
    const tile = (big: React.ReactNode, small: string, lime?: boolean, id?: string) => (
      <div className="rounded-[12px] px-3 py-2" style={{ background: 'var(--bg-raised)' }} data-testid={id}>
        <span className="text-[18px] font-black" style={{ color: lime ? 'var(--lime-text)' : 'var(--text-primary)' }}>{big}</span>{' '}
        <span className="text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>{small}</span>
      </div>
    )
    const dot = (colour: string) => <span aria-hidden className="inline-block rounded-full shrink-0" style={{ width: 8, height: 8, background: colour }} />
    return (
      <div data-testid={testid}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[22px] font-black leading-tight" style={{ letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>{c.name}</div>
            <div className="text-[12.5px] mt-1 font-bold flex items-baseline gap-1.5" style={{ color: 'var(--text-muted)' }} data-testid={`court-headline${sfx}`}><span className="self-center">{dot(tone[st.state].text)}</span><span><span style={{ color: tone[st.state].text }}>{statusWord}</span> · {statusLine}</span></div>
          </div>
          <button type="button" onClick={() => setSel(null)} aria-label="Close" className="shrink-0 inline-flex items-center justify-center rounded-full text-[15px] font-bold" style={{ width: 34, height: 34, background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>✕</button>
        </div>

        <div className="lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-6 mt-3">
          <div>
            <div className="flex items-center gap-3 lg:flex-col lg:items-stretch">
              <div className="lg:flex lg:justify-center">{ring}</div>
              <div className="flex-1 grid gap-2">
                {tile(c.today, c.today === 1 ? 'game today' : 'games today', false, `court-games${sfx}`)}
                {showMoney && r.openValue > 0 ? tile(money(r.openValue, currency), 'left to sell', true, `court-left${sfx}`) : tile(`${r.openNow}h`, 'still open', r.openNow > 0, `court-left${sfx}`)}
              </div>
            </div>
            <div className="hidden lg:flex flex-col gap-2 mt-4">{actions(c, sfx)}</div>
          </div>

          <div className="mt-4 lg:mt-0 min-w-0">
            <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--text-subtle)' }}>{isNow ? 'Rest of today' : `From ${fmtMinutes(at)}`} on {c.name}</div>
            {isNow && <div className="flex items-center gap-2 mt-2 mb-2" aria-hidden><span className="text-[10.5px] font-black" style={{ color: 'var(--lime-text)' }}>NOW {fmtMinutes(nowMinutes)}</span><span className="flex-1" style={{ height: 2, background: 'var(--lime-text)' }} /></div>}
            {items.length === 0 && <div className="py-3 text-[13px]" style={{ color: 'var(--text-muted)' }} data-testid={`court-empty${sfx}`}>{day.finished ? 'The court is closed for today.' : 'Nothing more today: no games and nothing left to sell.'}</div>}
            <div className="flex flex-col gap-2 mt-2" data-testid={`court-agenda${sfx}`}>
              {shown.map(it => {
                const time = <div className="w-[48px] lg:w-[62px] shrink-0 text-[12.5px] lg:text-[14px] font-black pt-3 whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{fmtMinutes(it.at).replace(':00', '')}</div>
                if (it.kind === 'game' || it.kind === 'block') {
                  const b = it.b!
                  const nowOn = b.start <= at && b.end > at
                  return (
                    <div key={b.id} className="flex gap-2.5" data-testid={`court-item${sfx}`} data-kind={it.kind}>
                      {time}
                      <div className="flex-1 min-w-0 rounded-[13px] px-3 py-2.5 flex items-center gap-2" style={it.kind === 'block' ? { background: 'var(--brand-crimson-muted)', border: '1px solid var(--brand-crimson)' } : { background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#fff' }}>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-black truncate" style={{ color: it.kind === 'block' ? 'var(--text-primary)' : '#fff' }}>{it.kind === 'block' ? 'Blocked' : `${b.who ?? 'Booking'} · ${b.people.length} ${b.people.length === 1 ? 'player' : 'players'}`}</div>
                          <div className="text-[11.5px] mt-0.5" style={{ color: it.kind === 'block' ? 'var(--text-muted)' : '#d6e4ff' }}>{fmtMinutes(b.start)} – {fmtMinutes(b.end)}{nowOn ? ' · on now' : ''}</div>
                        </div>
                        {it.kind === 'game' && <span className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold whitespace-nowrap" style={{ color: '#fff' }}>{dot(b.unpaid > 0 ? '#F28C38' : '#22b06c')}{b.unpaid > 0 ? `${b.unpaid} to pay` : 'Paid'}</span>}
                      </div>
                    </div>
                  )
                }
                const g = it.g!
                const lead = mins(g.from) - nowMinutes
                const can = showMoney && offersOn && lead >= MIN_LEAD_HOURS * 60
                const done = sent.includes(`${c.id}-${g.from}`)
                const sub = done ? 'Offer sent to players who have played here.' : can ? 'Offer it to players who have played here.' : 'Players can still book it in the app.'
                return (
                  <div key={g.from} className="flex gap-2.5" data-testid={`court-gap${sfx}`}>
                    {time}
                    <div className="flex-1 min-w-0 rounded-[13px] px-3 py-2.5 flex items-center gap-2" style={{ background: 'var(--bg-raised)' }}>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-black" style={{ color: 'var(--text-primary)' }}><span aria-hidden className="inline-block rounded-full mr-1.5 align-middle" style={{ width: 8, height: 8, background: '#c4e62a' }} />{fmtClockRange(g.from, g.to)} · {g.hours}h open{showMoney && g.value > 0 && <> · <span style={{ color: 'var(--lime-text)' }}>{money(g.value, currency)}</span></>}</div>
                        <div className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{sub}</div>
                      </div>
                      {done ? <span className="inline-flex items-center gap-1.5 text-[11.5px] font-extrabold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{dot('#22b06c')}Sent</span>
                        : can ? <button type="button" onClick={() => setOffer({ from: g.from, to: g.to })} data-testid={`court-offer${sfx}`} className="shrink-0 rounded-full px-3.5 text-[12.5px] font-extrabold" style={{ minHeight: 36, background: '#d4f53c', color: '#17240a' }}>Offer it</button> : null}
                    </div>
                  </div>
                )
              })}
            </div>
            {items.length > shown.length && <button type="button" onClick={() => setExpanded(e => ({ ...e, [c.id]: true }))} data-testid={`court-more${sfx}`} className="mt-2 text-[12.5px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>See the full day ({items.length - shown.length} more)</button>}
          </div>
        </div>
        <div className="flex lg:hidden gap-2 mt-4">{actions(c, sfx)}</div>
      </div>
    )
  }
  // Block the court (for maintenance or coaching) and the full day board: under the ring on a computer, along the bottom on a phone.
  const actions = (c: CourtProp, sfx: string) => (
    <>
      <Link href={`/admin?tab=bookings&venue=${encodeURIComponent(venueSlug)}&block=${encodeURIComponent(c.id)}`} data-testid={`court-block${sfx}`}
        className="flex-1 inline-flex items-center justify-center gap-2 rounded-full px-4 text-[13px] font-extrabold" style={{ minHeight: 42, color: 'var(--text-primary)', border: '1.5px solid var(--border)' }}><LockIcon size={15} />Block the court</Link>
      <Link href={boardHref} data-testid={`court-board${sfx}`}
        className="flex-1 inline-flex items-center justify-center gap-2 rounded-full px-4 text-[13px] font-extrabold" style={{ minHeight: 42, color: 'var(--text-primary)', border: '1.5px solid var(--border)' }}><GridIcon size={15} />Day board</Link>
    </>
  )

  const goal = showMoney && potential > 0
  const soft = 'var(--text-muted)'
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start" data-testid="court-day">
      {/* the day in one blue card */}
      <section className="order-1 lg:col-start-1 lg:row-start-1 rounded-[24px] p-5 lg:p-6" data-testid="day-card" aria-label="Today so far"
        // The same blue as a player's game ticket, white writing on it (its parts read these colours).
        style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', boxShadow: 'var(--shadow-float)', color: '#ffffff',
          ['--text-primary' as any]: '#ffffff', ['--text-muted' as any]: '#d6e4ff', ['--text-subtle' as any]: '#c4d6fb', ['--board-cell' as any]: 'rgba(255,255,255,.18)', ['--go-text' as any]: '#b9f6d6' }}>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-block text-[11px] font-extrabold uppercase rounded-xl px-3 py-1.5" style={{ letterSpacing: '0.1em', background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' }}>{isNow ? `Today so far · ${clock12(nowMinutes)}` : 'Your club at'}</span>
          {isNow && none && showMoney && <MoneyBubble kind="gain" size={12} testId="map-soldout">{day.finished ? closedWord : 'Sold out from now'}</MoneyBubble>}
        </div>
        {isNow ? (() => {
          // One number that matters, large: what is still to sell (lime). Everything else is one quiet line under it.
          const hot = showMoney && day.openValue > 0
          // Sold out (owners): the big number becomes what was taken today; the "Sold out" bubble above says the rest.
          const takenBig = showMoney && none && potential > 0
          return (
            <div className="mt-3 lg:mt-4" data-testid="map-title">
              <div data-testid="map-hot">
                <span className="block font-black leading-none text-[52px] lg:text-[72px]" style={{ letterSpacing: '-0.05em', color: 'var(--text-primary)' }}>{hot ? money(day.openValue, currency) : takenBig ? money(takings, currency) : <>{day.openNow}<span className="text-[26px] lg:text-[34px] ml-2.5" style={{ letterSpacing: '-0.02em' }}>{hoursFree}</span></>}</span>
                <span className="block text-[18px] lg:text-[20px] font-extrabold mt-1.5" data-testid="court-day-summary">
                  {takenBig ? `taken of ${money(potential, currency)} possible` : none ? (day.finished ? closedWord : 'Sold out from now') : hot ? <>still to sell today <span className="text-[13px] lg:text-[14px] font-bold" style={{ color: soft }}>· {day.openNow} {hoursFree}</span></> : courts.length > 1 ? `Book today - ${withSpace === 1 ? 'on 1 court' : `across ${withSpace} courts`}` : 'Book today'}
                </span>
              </div>
              {goal && (() => {
                // The whole day, in three parts that add up to the court cards: booked (every booking, paid or not), the hours
                // that went unsold earlier today, and what is still to sell from now.
                const booked = dayTotals ? dayTotals.booked : takings
                const possible = dayTotals ? Math.max(dayTotals.possible, booked + day.openValue) : potential
                const unsold = Math.max(0, possible - booked - day.openValue)
                const toPay = Math.max(0, Math.round((booked - takings) * 100) / 100)
                const pc = (n: number) => `${possible > 0 ? Math.min(100, (n / possible) * 100) : 0}%`
                return (
                  <>
                    <div className="flex h-[12px] rounded-full overflow-hidden mt-4" style={{ background: 'var(--board-cell)' }} aria-hidden data-testid="day-bar">
                      <div className="h-full" style={{ width: pc(booked), background: '#1f9a5f' }} />
                      {unsold > 0 && <div className="h-full" data-testid="day-bar-unsold" style={{ width: pc(unsold), background: 'repeating-linear-gradient(45deg, rgba(127,140,155,0.45) 0 4px, rgba(127,140,155,0.14) 4px 8px)' }} />}
                    </div>
                    {hot
                      ? <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] font-bold mt-2" style={{ color: soft }} data-testid="map-taken">
                          <span><b style={{ color: 'var(--go-text)' }}>{money(booked, currency)} booked</b>{toPay > 0 && <span className="text-[11.5px] font-semibold"> ({money(toPay, currency)} still to pay)</span>}</span>
                          {unsold > 0 && <span data-testid="map-unsold"><b style={{ color: 'var(--text-primary)' }}>{money(unsold, currency)}</b> went unsold earlier</span>}
                          <span><b style={{ color: 'var(--text-primary)' }}>{money(day.openValue, currency)}</b> still to sell</span>
                          <span className="ml-auto">{money(possible, currency)} possible</span>
                        </div>
                      : <div className={`text-[14px] font-bold mt-2.5${takenBig ? ' sr-only' : ''}`} style={{ color: soft }} data-testid="map-taken"><b style={{ color: 'var(--text-primary)' }}>{money(booked, currency)}</b> booked of {money(possible, currency)} possible</div>}
                  </>
                )
              })()}
              <div className="text-[13px] font-bold mt-2.5 lg:hidden" style={{ color: soft }}><span data-testid="map-number">{bookingsToday}</span> {bookingsToday === 1 ? 'booking' : 'bookings'}{(bookingsToday > 0 || bookingsLastWeek > 0) && <> · <span data-testid="map-compare">{comparison(bookingsToday - bookingsLastWeek, weekdayShort)}</span></>}</div>
            </div>
          )
        })() : (
          <div className="font-black leading-none mt-1.5" style={{ fontSize: 44, letterSpacing: '-0.03em' }} data-testid="map-title">{fmtMinutes(at)}</div>
        )}
        <div className={`text-[13px] font-bold mt-2.5${isNow ? ' lg:hidden' : ''}`} style={{ color: soft }} data-testid="map-sub">
          {isNow
            ? `${bookedPct !== null ? `${bookedPct}% of hours booked · ` : ''}${playing} ${playing === 1 ? 'court' : 'courts'} playing · ${free} free${stillToPlay > 0 ? ` · ${stillToPlay} still to play` : ''}`
            : `${playing} of ${courts.length} courts booked at ${fmtMinutes(at)}${playing === courts.length ? ': your courts are full' : ''}`}
        </div>
        {!isNow && <div className="text-[13px] font-bold mt-3" style={{ color: day.openValue > 0 ? '#ffe566' : soft }} data-testid="court-day-summary">{summary}</div>}
        {unpaidChase !== null && unpaidChase > 0 && <div className="text-[13px] font-bold mt-1" style={{ color: soft }}>{unpaidChase} {unpaidChase === 1 ? 'share' : 'shares'} to chase</div>}
        {/* PC: three number tiles, then the green Fill them under them. Phone: the tiles are one line (above) and Fill them sits under it. */}
        {(isNow || fill) && (
          <div className={`flex flex-col gap-4${fill ? ' mt-4' : ''} ${isNow ? 'lg:mt-5' : ''}`}>
        {isNow && (
          <div className="hidden lg:grid grid-cols-3 gap-2.5" data-testid="map-tiles">
            {[
              { k: 'Bookings today', v: String(bookingsToday), b: bookingsToday > 0 || bookingsLastWeek > 0 ? <MoneyBubble kind="wait" size={11}>{comparison(bookingsToday - bookingsLastWeek, weekdayShort)}</MoneyBubble> : null },
              { k: 'Hours booked', v: bookedPct !== null ? `${bookedPct}%` : '—', b: <MoneyBubble kind="wait" size={11}>{stillToPlay > 0 ? `${stillToPlay} still to play` : 'none left to play'}</MoneyBubble> },
              { k: 'Courts right now', v: `${playing} playing`, b: <MoneyBubble kind="none" size={11}>{free} free</MoneyBubble> },
            ].map(t => (
              <div key={t.k} className="rounded-2xl px-4 py-3.5" style={{ background: 'var(--board-cell)' }}>
                <div className="text-[12px] font-extrabold" style={{ color: 'var(--text-muted)' }}>{t.k}</div>
                <div className="text-[26px] font-black my-1" style={{ letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>{t.v}</div>
                {t.b}
              </div>
            ))}
          </div>
        )}
            {fill && <div className="flex flex-wrap gap-2.5">{fill}</div>}
          </div>
        )}
        {yesterday && <div className="mt-3 pt-3 lg:mt-5 lg:pt-4" style={{ borderTop: '1px solid var(--border)' }}>{yesterday}</div>}
      </section>

      <div className="order-3 lg:col-start-2 lg:row-start-1 flex flex-col gap-6 min-w-0">{aside}</div>

      {/* the courts: each one once, with (owners) its money for the day */}
      <section className="order-2 lg:col-span-2 lg:row-start-2" aria-label="Courts today">
        <div className="flex items-center justify-between gap-3 mb-2.5 px-0.5">
          <div className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--label-blue)' }}>Courts today</div>
          <span className="lg:hidden text-[12px]" style={{ color: 'var(--text-subtle)' }}>Tap a court for its briefing</span>
          {/* PC: see the courts at another time today, and (owners) switch the cards between the ring and hour columns */}
          <span className="hidden lg:flex items-center gap-1.5 flex-wrap justify-end" data-testid="time-scrub">
            <button type="button" onClick={() => setAt(nowMinutes)} data-testid="time-now" aria-pressed={isNow} className="text-[11.5px] font-extrabold rounded-full px-3 py-1"
              style={isNow ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', border: '1.5px solid transparent' } : { color: 'var(--text-muted)', border: '1.5px solid var(--border)' }}>Now</button>
            {chips.map(m => (
              <button key={m} type="button" onClick={() => setAt(m)} data-testid="time-chip" aria-pressed={at === m} className="text-[11.5px] font-extrabold rounded-full px-3 py-1"
                style={at === m ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', border: '1.5px solid transparent' } : { color: 'var(--text-muted)', border: '1.5px solid var(--border)' }}>{fmtMinutes(m)}</button>
            ))}
            {revenueByCourt && (
              <span className="inline-flex p-[3px] rounded-full ml-2" style={{ background: 'var(--bg-raised)' }}>
                {([[false, 'Pie', 'court-revenue-pie'], [true, 'Graph', 'court-revenue-graph']] as const).map(([g, t, id]) => (
                  <button key={id} type="button" onClick={() => setGraph(g)} aria-pressed={graph === g} data-testid={id} className="text-[11.5px] font-extrabold px-3 py-1 rounded-full"
                    style={graph === g ? { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' } : { color: 'var(--text-primary)', opacity: 0.8 }}>{t}</button>
                ))}
              </span>
            )}
          </span>
        </div>
        <div className={`grid grid-cols-1 sm:grid-cols-2 gap-4${courts.length >= 3 ? ' lg:grid-cols-3' : ''}`}>
          {courts.map(c => {
            const st = states.get(c.id)!
            const r = c.row
            const rv = revenueByCourt?.[c.id]
            const soldOut = r.sellable > 0 && r.openNow === 0 && !day.finished
            // Fill it opens the offer for the first gap that is still far enough away to sell. If every gap starts too soon
            // it says so, instead of a button that only reopens the briefing.
            const fillEl = r.openNow > 0 && showMoney && offersOn ? (() => {
              const offerable = r.openRanges.find(g => g.from.length === 5 && parseInt(g.from.slice(0, 2), 10) * 60 - nowMinutes >= MIN_LEAD_HOURS * 60)
              return offerable ? (
                <button type="button" data-testid="court-fill" onClick={e => { e.stopPropagation(); setSel(c.id); setOffer({ from: offerable.from, to: offerable.to }) }} className="hidden sm:inline-flex shrink-0 rounded-full px-4 py-2 text-[12px] font-black"
                  style={{ background: '#d4f53c', color: '#17240a' }}>Fill it</button>
              ) : (
                <span data-testid="court-too-late" className="hidden sm:inline-flex shrink-0 text-[11.5px] font-bold text-right leading-tight" style={{ color: 'var(--text-muted)' }}>Too late<br />to offer</span>
              )
            })() : null
            const dot = <i aria-hidden style={{ width: 8, height: 8, borderRadius: 99, display: 'inline-block', background: st.state === 'playing' ? '#1f9a5f' : st.state === 'blocked' ? '#c4343a' : '#8a94a0', boxShadow: st.state === 'playing' && isNow ? '0 0 0 4px rgba(31,154,95,0.22)' : undefined }} />
            return (
              <div key={c.id} role="button" tabIndex={0} onClick={() => setSel(sel === c.id ? null : c.id)} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); setSel(sel === c.id ? null : c.id) } }} data-testid="court-tile" aria-pressed={sel === c.id}
                aria-label={`${c.name}: ${st.state === 'playing' ? `${st.who ?? 'booked'} until ${fmtMinutes(st.until!)}` : st.state === 'blocked' ? 'blocked' : 'free'}${r.openNow > 0 ? `, ${r.openNow} ${r.openNow === 1 ? 'hour' : 'hours'} to sell` : ''}`}
                className="text-left rounded-[20px] p-5 transition-shadow cursor-pointer"
                style={{ background: rv ? 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.015)), var(--bg-surface)' : 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: sel === c.id ? '0 0 0 2px var(--text-primary)' : 'var(--shadow-float)' }}>
                {rv ? (
                  <>
                    {/* Owners: each court once. Who is on, the money booked against what it could earn, what is still to sell, and the day. */}
                    <span className="flex items-center gap-3">
                      <CourtBadge name={c.name} />
                      <span className="min-w-0">
                        <span className="text-[11px] font-black whitespace-nowrap inline-flex items-center gap-1.5" style={{ letterSpacing: '0.08em', color: st.state === 'playing' ? 'var(--go-text)' : 'var(--text-muted)' }} data-testid="court-status">{dot}{st.state === 'playing' ? (isNow ? 'PLAYING NOW' : 'PLAYING') : st.state === 'blocked' ? 'BLOCKED' : isNow ? 'FREE NOW' : 'FREE'}</span>
                        <span className="block text-[14px] font-extrabold truncate mt-0.5" style={{ color: 'var(--text-primary)' }}>
                          {st.state === 'playing' ? (st.who ?? 'Booked') : st.state === 'blocked' ? 'Blocked' : st.next ? (st.next.who ?? 'Next booking') : 'Free'}
                          <span className="font-semibold text-[12.5px]" style={{ color: 'var(--text-muted)' }}> · {st.state === 'playing' || st.state === 'blocked' ? `until ${fmtMinutes(st.until!)}` : st.next ? `next at ${fmtMinutes(st.next.start)}` : 'nothing more today'}</span>
                        </span>
                      </span>
                      {fillEl && <span className="ml-auto">{fillEl}</span>}
                    </span>
                    {graph ? <span className="block mt-4"><Hours row={rv} colour="#1f9a5f" maxFee={maxFee} /></span> : (
                      <span className="flex items-center gap-5 mt-4">
                        <GlowRing row={rv} />
                        <span className="min-w-0">
                          <span className="block text-[32px] font-black leading-none" style={{ letterSpacing: '-0.02em', color: 'var(--text-primary)' }} data-testid="court-booked">{money(rv.booked, currency)}</span>
                          <span className="block text-[12.5px] mt-1.5" style={{ color: 'var(--text-muted)' }}>booked of {money(rv.possible, currency)} · {rv.bookedHours} of {rv.sellableHours} h</span>
                          <span className="flex flex-wrap gap-1.5 mt-2">
                            {/* This court's part of what the whole club has booked today; only worth saying when more than one court has bookings. */}
                            {rv.share !== null && rv.booked > 0 && rv.share < 100 && <MoneyBubble kind="gain" size={11} testId="court-share">{rv.share}% of today&apos;s takings</MoneyBubble>}
                            {r.openNow > 0 ? (
                              <span data-testid="court-coin" className="text-[11px] font-extrabold rounded-full px-2.5 py-[2px] whitespace-nowrap" style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }}>{r.openValue > 0 ? `${money(r.openValue, currency)} still to sell` : `${r.openNow} ${r.openNow === 1 ? 'hour' : 'hours'} open`}</span>
                            ) : soldOut ? <MoneyBubble kind="gain" size={11} testId="court-soldout">Sold out</MoneyBubble> : null}
                          </span>
                        </span>
                      </span>
                    )}
                    {graph ? <span className="block text-[11.5px] mt-1 font-semibold" style={{ color: 'var(--text-muted)' }}>{money(rv.booked, currency)} of {money(rv.possible, currency)} · each column is an hour</span> : <DayStrip row={rv} nowMinutes={nowMinutes} />}
                  </>
                ) : (
                  <>
                <span className="flex items-center justify-between gap-2">
                  <CourtBadge name={c.name} />
                  <span className="text-[11px] font-black whitespace-nowrap inline-flex items-center gap-1.5" style={{ letterSpacing: '0.08em', color: 'var(--text-primary)' }}>{dot}{st.state === 'playing' ? (isNow ? 'LIVE' : <><span className="sm:hidden">BUSY</span><span className="hidden sm:inline">PLAYING</span></>) : st.state === 'blocked' ? 'BLOCKED' : 'FREE'}</span>
                </span>
                <span className="flex items-center gap-2.5 mt-3 min-h-[38px]">
                  {ringEl(c, 'hidden sm:inline-flex order-last ml-auto')}
                  {st.state === 'playing' && st.people.length > 0 && <Avatars people={st.people} />}
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>
                      {st.state === 'playing' ? (st.who ?? 'Booked') : st.state === 'blocked' ? 'Blocked' : st.next ? `${st.next.who ?? 'Next booking'}` : 'Free'}
                    </span>
                    <span className="block text-[12px]" style={{ color: 'var(--text-muted)' }}>
                      {st.state === 'playing' || st.state === 'blocked' ? `until ${fmtMinutes(st.until!)}` : st.next ? `next ${fmtMinutes(st.next.start)}` : 'nothing more today'}
                    </span>
                  </span>
                </span>
                <span className="hidden sm:grid gap-[3px] mt-3" style={{ gridTemplateColumns: `repeat(${Math.max(n, 1)}, minmax(0,1fr))` }} aria-hidden>
                  {r.cells.map(cell => <i key={cell.hour} style={{ height: 12, borderRadius: 4, display: 'block', ...cellStyle(cell) }} />)}
                </span>
                <span className="flex mt-3.5 items-center">
                  {r.openNow > 0 ? (
                    <span className="flex w-full items-center justify-between gap-3">
                    <span className="min-w-0" data-testid="court-coin">
                      {showMoney && r.openValue > 0 ? (
                        <>
                          <span className="block text-[20px] sm:text-[24px] font-black leading-none" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{money(r.openValue, currency)}</span>
                          <span className="block text-[11.5px] mt-1" style={{ color: 'var(--text-muted)' }}>{r.openNow} {r.openNow === 1 ? 'hour' : 'hours'} still to sell</span>
                        </>
                      ) : (
                        <span className="block text-[12.5px] font-extrabold" style={{ color: 'var(--text-primary)' }}>{r.openNow} {r.openNow === 1 ? 'hour' : 'hours'} open</span>
                      )}
                    </span>
                    {fillEl}
                    </span>
                  ) : soldOut ? (
                    <MoneyBubble kind="gain" size={11} testId="court-soldout">Sold out</MoneyBubble>
                  ) : (
                    <span className="text-[11px] font-bold py-1" style={{ color: 'var(--text-subtle)' }}>{day.finished ? (st.state === 'playing' ? 'Booked' : 'Closed') : r.sellable === 0 ? 'Not on sale' : ''}&nbsp;</span>
                  )}
                  {ringEl(c, 'inline-flex sm:hidden ml-auto')}
                </span>
                  </>
                )}
              </div>
            )
          })}
        </div>
        <div className="hidden lg:block text-[12px] mt-2.5 px-0.5" style={{ color: 'var(--text-subtle)' }}>Tap a court for its briefing · tap a time to see the courts then</div>

        {/* computer: the briefing opens under the courts */}
        <div className="hidden lg:block">
          {selected && <div className="mt-4 rounded-[20px] px-5 pt-5 pb-3" style={{ ...card, background: 'linear-gradient(180deg, var(--brand-primary-muted), var(--bg-surface) 180px)' }}>{briefing({ c: selected, testid: 'court-briefing' })}</div>}
        </div>
        {/* phone: the briefing is a sheet */}
        {selected && (
          <div className="lg:hidden fixed inset-0 z-[70] flex items-end" role="dialog" aria-modal="true" aria-label={`${selected.name} briefing`}>
            <div className="absolute inset-0" style={{ background: 'rgba(8,10,14,0.55)' }} onClick={() => setSel(null)} />
            <div className="relative w-full max-h-[85vh] overflow-y-auto rounded-t-[26px] px-4 pt-3" style={{ background: 'var(--bg-surface)', borderTop: '1px solid var(--border)', paddingBottom: 'calc(22px + env(safe-area-inset-bottom))' }}>
              <div className="mx-auto mb-3" style={{ width: 42, height: 4, borderRadius: 4, background: 'var(--text-subtle)', opacity: 0.6 }} />
              {briefing({ c: selected, testid: 'court-briefing-m' })}
            </div>
          </div>
        )}
      </section>

      {offer && (
        <OfferSheet venueSlug={venueSlug} date={date} from={offer.from} to={offer.to} bounds={bounds ?? undefined} onClose={() => setOffer(null)}
          onSent={() => { setSent(s => [...s, `${sel}-${offer.from}`]); setOffer(null); router.refresh() }} />
      )}
    </div>
  )
}
