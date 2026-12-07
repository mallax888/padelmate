import { fmtClock } from '@/lib/clock'
import Link from 'next/link'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import type { TodaySummary } from '@/lib/today'
import ViewSwitch from '@/components/ui/ViewSwitch'
import type { ViewMode } from '@/lib/view-mode'
import { AutoRefresh, VenuePicker } from '@/components/admin/TodayControls'
import YesterdayStrip from '@/components/admin/YesterdayStrip'
import { FillButton, OverdueRow, UnpaidRow, type UnpaidLine } from '@/components/admin/TodayActionRows'
import ClubMap, { CourtBadge } from '@/components/admin/ClubMap'
import type { CourtRevenue } from '@/lib/court-revenue'
import type { MapBooking } from '@/lib/club-map'
import type { CourtDay } from '@/lib/court-day'
import type { Briefing } from '@/lib/briefing'
import QuietPlayersRow from '@/components/admin/QuietPlayersRow'
import type { FillGap, OverdueLine } from '@/lib/today-actions'
import MoneyBubble from '@/components/ui/MoneyBubble'
import GettingStarted, { type GettingStartedProps } from '@/components/admin/GettingStarted'

const display = { fontFamily: 'var(--font-display), Manrope, sans-serif' } as const
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const sectionLabel = { letterSpacing: '0.14em', color: 'var(--label-blue)' } as const

export type TodayViewProps = {
  venueSlug: string
  canSwitchView?: boolean // false when there is only one mode to be in
  mode?: ViewMode
  modes?: ViewMode[]
  venues: { slug: string; name: string }[]
  greeting: string
  staffName: string | null
  dateLabel: string
  lastWeekLabel: string // e.g. "Wed"
  currency: CurrencyCode
  summary: TodaySummary
  // total is null for front desk, who see how many shares are owed but not how much
  unpaid: { count: number; total: number | null; oldestDays: number | null; lines?: UnpaidLine[]; canRemind?: boolean }
  openSeats: { count: number; soonest: string | null }
  emptyHoursToday: number
  courtDay: CourtDay // each court, hour by hour, for the card that replaces "Courts right now"
  courtRevenue?: CourtRevenue | null // owners only: today's booked revenue by court, for the pie
  nowMinutes: number // the club's own time, in minutes since midnight
  map: { courts: { id: string; name: string; today: number; lastWeek: number }[]; bookings: MapBooking[]; takings: number; bounds: { from: string; to: string } | null; date: string }
  closeToday: string | null // when the club closes today (null = closed all day)
  notOpenYet: boolean // owners only: the club has courts but isn't open for booking
  showMoney: boolean // owners see money; front desk does not
  roleLabel: string | null
  // Owners only: yesterday at a glance, the same numbers as the morning message.
  briefing?: { b: Briefing; weekday: string; yesterdayLabel: string; brandNew?: boolean } | null
  // Owners only: what the Fill and Remind buttons act on.
  actions?: {
    overdue: { lines: OverdueLine[]; total: number; notDueCount: number; notDueTotal: number } | null
    offersOn: boolean // the offers database change has been run
    fill: { gap: FillGap; bounds: { from: string; to: string } } | null // null: nothing left that can be offered today
    autoOpen: 'fill' | 'remind' | null // opened from a phone or email link
  } | null
  // Owners only: players who have gone quiet, for a "Message them" row at the top of Needs attention.
  quiet?: { count: number; names: string[]; booked: number } | null
  // The "Getting started" card, while the club is still being set up (null once done or hidden).
  gettingStarted?: GettingStartedProps | null
}

function AttentionRow({ href, tone, mark, title, text, bubble }: { href: string; tone: 'red' | 'yellow' | 'blue'; mark: string; title: string; text: string; bubble?: React.ReactNode }) {
  const color = tone === 'red' ? 'var(--brand-crimson)' : tone === 'yellow' ? 'var(--text-primary)' : 'var(--brand-primary-text)'
  const bg = tone === 'red' ? 'var(--brand-crimson-muted)' : tone === 'yellow' ? 'var(--brand-yellow-muted)' : 'var(--brand-primary-muted)'
  return (
    <Link href={href} className="flex items-center gap-3 p-4 rounded-[16px] mb-2 min-w-0" style={{ minHeight: 60, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
      <span aria-hidden className="inline-flex items-center justify-center rounded-[11px] font-extrabold shrink-0" style={{ width: 34, height: 34, background: bg, color }}>{mark}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{title}</span>
        <span className="block text-[12.5px] mt-0.5 font-semibold" style={{ color: 'var(--text-muted)' }}>{text}</span>
      </span>
      {bubble && <span className="shrink-0">{bubble}</span>}
      <span aria-hidden className={`${bubble ? '' : 'ml-auto '}text-lg`} style={{ color: 'var(--text-subtle)' }}>›</span>
    </Link>
  )
}

export default function TodayView(p: TodayViewProps) {
  const { summary: s, unpaid, openSeats } = p
  const q = `venue=${encodeURIComponent(p.venueSlug)}`
  const attention: React.ReactNode[] = []
  const act = p.showMoney ? p.actions : null
  if (act?.overdue && act.overdue.lines.length > 0) {
    // Owners: the overdue shares, with a button that reminds everyone who owes, right here.
    attention.push(<OverdueRow key="overdue" currency={p.currency} lines={act.overdue.lines} total={act.overdue.total} notDueCount={act.overdue.notDueCount} notDueTotal={act.overdue.notDueTotal} autoOpen={act.autoOpen === 'remind'} />)
  } else if (unpaid.count > 0) {
    attention.push(
      <UnpaidRow key="unpaid" currency={p.currency} lines={unpaid.lines ?? []} canRemind={!!unpaid.canRemind}
        title={`${unpaid.count} unpaid ${unpaid.count === 1 ? 'share' : 'shares'}`}
        bubble={unpaid.total !== null ? <MoneyBubble kind="loss" size={13} testId="unpaid-amount">{formatPrice(unpaid.total, p.currency)}</MoneyBubble> : undefined}
        text={act ? 'None are overdue yet. Those remind themselves.' : unpaid.oldestDays !== null ? `Oldest is ${unpaid.oldestDays === 0 ? 'from today' : unpaid.oldestDays === 1 ? '1 day old' : `${unpaid.oldestDays} days old`}` : ''} />,
    )
  }
  if (openSeats.count > 0) {
    attention.push(
      <AttentionRow key="seats" href={`/admin?tab=bookings&${q}`} tone="yellow" mark="+"
        title={`${openSeats.count} invite ${openSeats.count === 1 ? 'spot' : 'spots'} still open`}
        text={openSeats.soonest ? `Soonest: ${openSeats.soonest}` : 'Games starting in the next 24 hours'} />,
    )
  }
  if (p.notOpenYet) {
    attention.unshift(
      <AttentionRow key="notopen" href={`/admin/setup?${q}`} tone="yellow" mark="!"
        title="Booking is switched off for this club"
        text="Players see it as not taking bookings. Switch it back on in Club settings when you're ready." />,
    )
  }
  // Owners: players who have gone quiet come first, because a message to them is the one that brings bookings back.
  if (p.showMoney && p.quiet && p.quiet.count > 0) {
    attention.splice(p.notOpenYet ? 1 : 0, 0, <QuietPlayersRow key="quiet" venueSlug={p.venueSlug} club={p.venues.find(v => v.slug === p.venueSlug)?.name ?? 'your club'} count={p.quiet.count} names={p.quiet.names} booked={p.quiet.booked} currency={p.currency} />)
  }
  // Empty court time lives on the court card below (with the Fill them button), not in this list.
  const fillButton = act?.offersOn && act.fill
    ? <FillButton venueSlug={p.venueSlug} gap={act.fill.gap} bounds={act.fill.bounds} autoOpen={act.autoOpen === 'fill'} hero />
    : null

  const noCourts = s.courts.length === 0
  const aside = (
    <>
      <div>
        <div className="text-[11.5px] font-extrabold uppercase mb-2 px-0.5" style={sectionLabel}>Needs attention</div>
      <div>
        {attention.length > 0 ? attention : (
          <div className="px-3.5 py-4 text-sm rounded-2xl" style={{ ...card, color: 'var(--text-muted)' }}>All clear. Nothing needs your attention right now.</div>
        )}
      </div>
      </div>
      <div>
        <div className="text-[11.5px] font-extrabold uppercase mb-2 px-0.5" style={sectionLabel}>Next up</div>
      <div className="rounded-[20px] overflow-hidden" style={{ ...card, background: 'var(--today-grad), var(--bg-surface)', border: '1px solid var(--today-edge)' }} data-testid="next-up">
        {s.nextUp.length === 0 ? (
          <div className="px-3.5 py-4 text-sm" style={{ color: 'var(--text-muted)' }}>No more bookings today.</div>
        ) : s.nextUp.map(n => (
          <div key={n.id} className="flex items-center gap-3 px-3.5 py-3" style={{ minHeight: 64, borderBottom: '1px solid var(--border)' }}>
            <CourtBadge name={n.courtName} testId="next-up-court" />
            <div className="min-w-0">
              <div className="text-[19px] font-extrabold leading-tight" style={{ ...display, color: 'var(--text-primary)' }}>{fmtClock(n.start)}</div>
              <div className="text-[13px] font-bold truncate mt-0.5" style={{ color: 'var(--text-muted)' }}><span className="sr-only">{n.courtName} · </span>{n.bookerName ?? 'Booking'} · {n.players} {n.players === 1 ? 'player' : 'players'}</div>
            </div>
            <span className="ml-auto"><MoneyBubble kind={n.unpaid > 0 ? 'loss' : 'gain'} size={11} testId="next-up-paid">{n.unpaid > 0 ? `${n.unpaid} unpaid` : 'All paid'}</MoneyBubble></span>
          </div>
        ))}
        {s.nextUpMore > 0 && (
          <Link href={`/admin?tab=board&${q}`} data-testid="next-up-more" className="flex items-center justify-between gap-3 px-3.5 py-3.5 text-[13px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>
            <span>+ {s.nextUpMore} more today</span><span>See them on the Board ›</span>
          </Link>
        )}
      </div>

      {/* owners only: news for everyone (closures, events) is written on the Players page */}
      {p.showMoney && !noCourts && <div className="text-[12.5px] mt-4 px-0.5" style={{ color: 'var(--text-muted)' }} data-testid="news-link">Closures, events and news: <Link href={`/players?${q}#news`} className="font-extrabold" style={{ color: 'var(--brand-primary-text)' }}>Players › Club news</Link></div>}

      </div>
    </>
  )
  return (
    <div className="w-full flex flex-col">
      <AutoRefresh />
      {/* On a computer the page title is the first thing on the page; the club picker sits under it, and the Manager switch is in the sidebar. */}
      {/* On a phone the Manager switch sits on the right, and the club switcher gets the whole line under it. */}
      <div className="flex flex-wrap items-center justify-end lg:justify-start gap-3 mt-4">
        <VenuePicker venues={p.venues} value={p.venueSlug} />
        {p.canSwitchView !== false && <div className="lg:hidden order-first"><ViewSwitch mode={p.mode ?? 'manager'} modes={p.modes} /></div>}
      </div>

      <h1 className="order-first text-2xl font-semibold">
        {p.greeting}{p.staffName ? `, ${p.staffName}` : ''}
        {p.roleLabel && (
          <span className="ml-2.5 align-middle text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full"
            style={{ letterSpacing: '0.06em', fontFamily: 'var(--font-body), sans-serif', ...(p.showMoney
              ? { color: 'var(--brand-primary-text)', background: 'var(--brand-primary-muted)', border: '1px solid var(--brand-primary)' }
              : { color: 'var(--text-muted)', background: 'var(--bg-raised)', border: '1px solid var(--border)' }) }}>{p.roleLabel}</span>
        )}
      </h1>
      <div className="order-first text-sm mt-1" style={{ color: 'var(--text-muted)' }}>{p.dateLabel}</div>

      {p.gettingStarted && <GettingStarted {...p.gettingStarted} />}

      {/* Phone: one column, the courts first, then needs attention and next up. Computer: the big blue card and the two side cards in a row, the courts underneath. */}
      {noCourts ? (
        <div className="grid gap-6 mt-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
          <div className="rounded-[20px] px-3.5 py-4 text-sm" style={{ ...card, color: 'var(--text-muted)' }}>
            This club has no courts set up yet.{p.showMoney ? <> <Link href={`/admin/setup?${q}`} style={{ color: 'var(--brand-primary-text)', fontWeight: 700 }}>Set up this club</Link>.</> : ' Ask the owner to add them.'}
          </div>
          <div className="flex flex-col gap-6">{aside}</div>
        </div>
      ) : (
        <div className="mt-6">
          <ClubMap venueSlug={p.venueSlug} date={p.map.date} day={p.courtDay} bookings={p.map.bookings} nowMinutes={p.nowMinutes} currency={p.currency} showMoney={p.showMoney}
            offersOn={!!act?.offersOn} bounds={p.map.bounds} boardHref={`/admin?tab=board&${q}`} weekdayShort={p.lastWeekLabel} bookingsToday={s.bookings.today} bookingsLastWeek={s.bookings.lastWeek}
            takings={s.revenue.today} fill={fillButton} aside={aside}
            yesterday={p.briefing ? <YesterdayStrip hero b={p.briefing.b} currency={p.currency} weekday={p.briefing.weekday} label={p.briefing.yesterdayLabel} brandNew={p.briefing.brandNew} /> : null}
            revenueByCourt={p.showMoney && p.courtRevenue ? Object.fromEntries(p.courtRevenue.rows.map(r => [r.id, r])) : null}
            dayTotals={p.showMoney && p.courtRevenue ? { booked: p.courtRevenue.booked, possible: p.courtRevenue.possible } : null}
            stillToPlay={s.bookings.remaining} bookedPct={p.courtDay.pct} unpaidChase={p.showMoney ? null : unpaid.count}
            courts={p.courtDay.rows.map(r => ({ id: r.id, name: r.name, row: r, today: p.map.courts.find(c => c.id === r.id)?.today ?? 0, lastWeek: p.map.courts.find(c => c.id === r.id)?.lastWeek ?? 0 }))} />
        </div>
      )}
    </div>
  )
}
