import Link from 'next/link'
import type { ComponentProps } from 'react'
import ClubPicker from '@/components/ui/ClubPicker'
import Glyph from '@/components/ui/Glyph'
import { HERO_BG } from '@/components/ui/PageHero'
import PageHello from '@/components/ui/PageHello'
import { HowPaid, PERIOD_LABEL, Sources, type OwedLine } from '@/components/admin/MoneyTab'
import RemindShareButton from '@/components/admin/RemindShareButton'
import { BLUE, Box, CARD, Head } from '@/components/admin/ReportParts'
import { fmtClock } from '@/lib/clock'
import type { CurrencyCode } from '@/lib/currency'
import { PERIODS, type MoneyTab } from '@/lib/money-tab'

// A manager's Money tab: what the club took and how that compares, who still owes, and the way into Busy times, Takings
// and Numbers. Profit, running costs, payback, payouts and PadelTech's fee are the investor's and are never sent here.
const main = { color: 'var(--text-primary)' } as const, quiet = { color: 'var(--text-muted)' } as const, OWED = 'var(--busy-amber)'
type Sum = { amount: number; count: number }

export default function ManagerMoney({ clubs, venueSlug, clubName, currency, tab: t, budget, owed, people, hire, entries, today, hello, tagged }: {
  clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; currency: CurrencyCode; tab: MoneyTab
  /** This month's plan and all the income counted against it; null without a budget, or for a shorter period. */ budget: { goal: number; income: number } | null
  owed: { count: number; total: number; lines: OwedLine[] }; /** How many people owe. */ people: number; hire: Sum | null; entries: Sum; today: string
  hello: { greeting: string; name: string | null; date: string }; /** Say "Manager" beside the date: only for someone with more than one view. */ tagged: boolean
}) {
  const sign = currency === 'zar' ? 'R' : '$'
  const exact = (n: number) => `${sign}${n.toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const money = (n: number) => exact(n).replace(/\.00$/, '')
  const q = (extra: Record<string, string> = {}) => new URLSearchParams({ venue: venueSlug, ...extra }).toString()
  const dayLabel = (d: string) => (d === today ? 'today' : new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z')))
  // ▲ 6% on November, ▼ 4 points: against the same stretch of the period before.
  const versus = (diff: number | null, unit: string, same: string) => (diff === null ? '' : diff === 0 ? same : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toLocaleString('en-NZ')}${unit}`)
  const compared = versus(t.moneyChange, `% on ${t.prevLabel}`, `Same as ${t.prevLabel}`)
  const extra = [hire && hire.count > 0 ? `${money(hire.amount)} gear hire` : ''].filter(Boolean)[0]
  const pct = budget ? Math.round(budget.income / budget.goal * 100) : 0

  const tile = (testId: string, label: string, value: string, note: string, colour?: string, href?: string) => {
    const inner = <>
      <div className="text-[12.5px] leading-snug" style={quiet}>{label}</div>
      <div className="text-[22px] leading-tight mt-0.5 price-figure" style={colour ? { color: colour } : main} data-testid={`${testId}-value`}>{value}</div>
      <div className="text-[12px] font-bold leading-snug" style={quiet}>{note}</div>
    </>
    return href ? <Link href={href} className="rounded-[16px] px-3.5 py-2.5 min-w-0 block" style={CARD} data-testid={testId}>{inner}</Link>
      : <div className="rounded-[16px] px-3.5 py-2.5 min-w-0" style={CARD} data-testid={testId}>{inner}</div>
  }
  const look = (icon: ComponentProps<typeof Glyph>['name'], title: string, sub: string, href: string, testId: string) => (
    <Link key={href} href={href} data-testid={testId} className="flex items-center gap-3 px-3.5 py-2" style={{ minHeight: 58 }}>
      <span aria-hidden className="shrink-0 grid place-items-center rounded-[11px] text-white text-[17px]" style={{ width: 36, height: 36, background: BLUE }}><Glyph name={icon} /></span>
      <span className="flex-1 min-w-0"><span className="block text-[15px] font-bold" style={main}>{title}</span><span className="block text-[12.5px]" style={quiet}>{sub}</span></span>
      <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
    </Link>
  )

  return (
    <div className="w-full max-w-[1100px] mx-auto" data-testid="money-tab" data-level="manager">
      <PageHello greeting={hello.greeting} name={hello.name} date={hello.date} role={tagged ? 'Manager' : null} />
      <div className="mt-4">{clubs.length > 1 ? <ClubPicker choices={clubs} current={venueSlug} hrefPrefix={`/admin/money?p=${t.period}&venue=`} /> : <p className="text-[13px] font-bold mb-3" style={quiet}>{clubName}</p>}</div>

      <section className="rounded-[24px] p-5 lg:p-6 text-white" data-testid="money-hero" style={{ background: HERO_BG, boxShadow: 'var(--shadow-float)' }}>
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>{t.period === 'today' ? 'Taken today' : t.period === 'week' ? 'Taken this week' : 'Taken this month'}</div>
        <div className="leading-none mt-1.5 price-figure" style={{ fontSize: 'clamp(38px, 12vw, 48px)', letterSpacing: '-0.03em', color: '#ffffff' }} data-testid="money-hero-amount">{money(t.money)}</div>
        {(compared || extra) && <div className="text-[13.5px] font-bold mt-2" style={{ color: '#dbe6ff' }} data-testid="money-compared">{compared}{extra && <span data-testid="money-hire">{compared ? ' · ' : ''}plus {extra}</span>}</div>}
        {budget && (
          <div className="mt-4" data-testid="money-budget">
            <div className="flex justify-between gap-3 text-[13px] font-extrabold"><span>{pct}% of budget</span><span>{money(budget.income)} of {money(budget.goal)}</span></div>
            <div className="h-[7px] rounded-full overflow-hidden mt-1.5" style={{ background: 'rgba(255,255,255,.25)' }}><div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: '#d4f53c' }} /></div>
            {Math.round(t.money) !== budget.income && <div className="text-[12px] mt-1.5" style={{ color: '#dbe6ff' }}>Counts memberships, entries and hire as well as games.</div>}
          </div>
        )}
        <div role="group" aria-label="Period" className="grid grid-cols-3 gap-2 mt-4 lg:max-w-[420px]" data-testid="money-periods">
          {PERIODS.map(pd => (
            <Link key={pd} href={`/admin/money?${q({ p: pd })}`} aria-current={pd === t.period ? 'true' : undefined} data-testid={`period-${pd}`}
              className="rounded-full text-center text-[13px] font-extrabold inline-flex items-center justify-center" style={pd === t.period
                ? { minHeight: 40, background: '#d4f53c', color: '#17240a' }
                : { minHeight: 40, color: '#ffffff', border: '1.5px solid rgba(255,255,255,.38)' }}>{PERIOD_LABEL[pd]}</Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-3" data-testid="money-kpis">
        {tile('money-full', 'Courts full', t.full === null ? '–' : `${t.full}%`, versus(t.fullChange, Math.abs(t.fullChange ?? 0) === 1 ? ' point' : ' points', `Same as ${t.prevLabel}`))}
        {tile('money-owed', 'Still owed', money(owed.total), people === 0 ? 'Nobody' : `${people} ${people === 1 ? 'person' : 'people'}`, owed.total > 0 ? OWED : undefined, `/admin?tab=analytics&${q()}#unpaid-shares`)}
        {tile('money-bookings', 'Bookings', t.bookings.toLocaleString('en-NZ'), t.prevBookings ? versus(t.bookings - t.prevBookings, '', `Same as ${t.prevLabel}`) : '')}
        {tile('money-entries', 'League and tournament entries', money(entries.amount), `${entries.count} ${entries.count === 1 ? 'entry' : 'entries'}`)}
      </div>

      {/* A phone reads: who owes, look closer, how people paid, where bookings came from. A computer has them in two columns. */}
      <div className="flex flex-col lg:grid gap-x-6 lg:grid-cols-2">
        <section className="contents lg:flex lg:flex-col min-w-0">
          <div className="order-1"><Head>Who still owes</Head>
          <Box testId="money-owed-list">
            {owed.lines.length === 0 ? <p className="text-[14px] px-4 py-4" style={quiet}>Everyone has paid their share.</p>
              : owed.lines.map(l => (
                <div key={l.id} className="flex items-center gap-3 px-3.5 py-2.5" style={{ minHeight: 60 }}>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-bold truncate" style={main}>{l.who}</div>
                    <div className="text-[12.5px] truncate" style={quiet}>{l.court}, {dayLabel(l.date)} {fmtClock(l.time)}</div>
                  </div>
                  <span className="text-[15px] shrink-0 price-figure" style={{ color: OWED }}>{exact(l.amount)}</span>
                  <RemindShareButton id={l.id} name={l.who.split(' ')[0]} />
                </div>
              ))}
            {owed.count > owed.lines.length && <Link href={`/admin?tab=analytics&${q()}#unpaid-shares`} className="flex items-center px-3.5 text-[13.5px] font-extrabold" style={{ minHeight: 48, color: 'var(--label-blue)' }} data-testid="money-owed-all">See all {owed.count} ›</Link>}
          </Box></div>
          <HowPaid tab={t} money={exact} desk className="mt-5 order-3" />
        </section>
        <section className="contents lg:flex lg:flex-col min-w-0">
          <div className="order-2"><Head>Look closer</Head>
          <Box testId="money-closer">
            {look('clock', 'Busy times', 'How full, hour by hour', `/admin?tab=analytics&${q()}`, 'closer-busy')}
            {look('dollar', 'Takings', 'By court, and download', `/admin?tab=reports&${q()}`, 'closer-takings')}
            {look('trend', 'Numbers', 'Players, budget and what’s growing', `/admin/numbers?${q()}`, 'closer-numbers')}
          </Box></div>
          <Sources tab={t} className="mt-5 order-4" />
          <p className="flex gap-2 text-[12.5px] leading-snug mt-4 px-1 order-5" style={quiet} data-testid="money-stays"><Glyph name="lock" className="shrink-0 mt-px" /><span>Profit, running costs, payback, bank payouts and PadelTech&apos;s fee stay with the investor.</span></p>
        </section>
      </div>
    </div>
  )
}
