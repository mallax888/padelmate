import Link from 'next/link'
import ClubPicker from '@/components/ui/ClubPicker'
import PageHello from '@/components/ui/PageHello'
import RemindShareButton from '@/components/admin/RemindShareButton'
import type { CurrencyCode } from '@/lib/currency'
import { PAY_LABEL, SOURCE_LABEL, type MoneyTab as Tab, type PayKind, type Period } from '@/lib/money-tab'
import type { ViewMode } from '@/lib/view-mode'
import { fmtClock } from '@/lib/clock'

// The Money tab. Owners: the whole business, Today · Week · Month, "making money?" first. Managers the owner trusts
// with it: Today · This week, what they act on (takings, how people paid for closing the desk, who still owes).
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const MUTED = { color: 'var(--text-muted)' } as const
const TEXT = { color: 'var(--text-primary)' } as const
const display = { fontFamily: 'var(--font-display), Manrope, sans-serif', letterSpacing: '-0.02em' } as const
const PAY_COLOUR: Record<PayKind, string> = { card: '#2c5fc4', gift: '#9fcf1c', credits: '#f59e0b', membership: '#8b5cf6', desk: '#8a929e' }
const PERIOD_LABEL = (p: Period, owner: boolean) => (p === 'today' ? 'Today' : p === 'week' ? (owner ? 'Week' : 'This week') : 'Month')

const Dot = ({ colour }: { colour: string }) => <span aria-hidden className="inline-block rounded-full shrink-0" style={{ width: 9, height: 9, background: colour }} />

type OwedLine = { id: string; who: string; court: string; date: string; time: string; amount: number }

export default function MoneyTab({ owner, clubs, venueSlug, clubName, currency, tab: t, periods, owed, idea, mode, modes, today, start = null, hello = null, hire = null, entries = null }: {
  owner: boolean; clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; currency: CurrencyCode
  tab: Tab; periods: Period[]; owed: { count: number; total: number; lines: OwedLine[] }; idea: { title: string; sub: string } | null
  mode: ViewMode; modes: ViewMode[]; today: string; start?: React.ReactNode
  hello?: { greeting: string; name: string | null; date: string } | null
  // Racket and ball hire paid for games in the period (078). Shown under Money in when there is some.
  hire?: { amount: number; count: number } | null
  // Paid tournament and league entries in the period, beside the bookings.
  entries?: { amount: number; count: number } | null
}) {
  const sign = currency === 'zar' ? 'R' : '$'
  const money = (n: number) => `${n < 0 ? '−' : ''}${sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const signed = (n: number) => `${n >= 0 ? '+' : '−'}${sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const q = (extra: Record<string, string> = {}) => new URLSearchParams({ venue: venueSlug, ...extra }).toString()
  const change = (c: number | null) => c === null ? null : (
    <span className="text-[12px] font-extrabold rounded-full px-2 py-0.5 whitespace-nowrap" data-testid="kpi-change"
      style={{ background: c >= 0 ? 'rgba(52,211,153,.18)' : 'var(--amber-muted)', color: c >= 0 ? '#0f9d6b' : 'var(--busy-amber)' }}>{c >= 0 ? '+' : '−'}{Math.abs(c)}%</span>
  )
  const periodWord = t.period === 'today' ? 'today' : t.period === 'week' ? 'this week' : 'this month'
  const paidTotal = t.paid.reduce((s, p) => s + p.amount, 0)
  const maxBar = Math.max(1, ...t.bars.map(b => Math.max(b.now, b.before)))
  const maxSource = Math.max(1, ...t.sources.map(s => s.count))
  const dayLabel = (d: string) => d === today ? 'today' : new Intl.DateTimeFormat('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'))

  return (
    <div className="w-full max-w-[1100px] mx-auto" data-testid="money-tab" data-level={owner ? 'full' : 'today'}>
      {/* The same top as every home screen: greeting, date and the mode tag; the club picker under it. */}
      {hello
        ? <PageHello greeting={hello.greeting} name={hello.name} date={hello.date} role={modes.length > 1 ? (mode === 'owner' ? 'Investor' : 'Manager') : null} />
        : <h1 className="page-title">Money</h1>}
      <div className="mt-4">{clubs.length > 1 ? <ClubPicker choices={clubs} current={venueSlug} hrefPrefix={`/admin/money?p=${t.period}&venue=`} /> : <p className="text-[13px] font-bold mb-4" style={MUTED}>{clubName}</p>}</div>

      {/* The money for the period, in the same blue card as a player's game ticket; the period switch sits on it. */}
      <section className="rounded-[24px] p-5 lg:p-6 mb-4 text-white" data-testid="money-hero" style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', boxShadow: 'var(--shadow-float)' }}>
        <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#cfe0ff' }}>{t.period === 'today' ? 'Today so far' : t.period === 'week' ? 'This week so far' : 'This month so far'}</div>
        <div className="font-black leading-none mt-1.5 price-figure" style={{ fontSize: 44, letterSpacing: '-0.03em', color: '#ffffff' }} data-testid="money-hero-amount">{money(t.money)}</div>
        <div className="text-[14px] font-bold mt-2" style={{ color: '#dbe6ff' }}>taken{owner ? ` · ${money(t.prevMoney)} ${t.prevLabel}` : ''}</div>
        <div role="group" aria-label="Period" className="grid gap-2 mt-4" style={{ gridTemplateColumns: `repeat(${periods.length}, minmax(0, 1fr))` }} data-testid="money-periods">
          {periods.map(pd => (
            <Link key={pd} href={`/admin/money?${q({ p: pd })}`} aria-current={pd === t.period ? 'true' : undefined} data-testid={`period-${pd}`}
              className="rounded-full text-center text-[13px] font-extrabold inline-flex items-center justify-center" style={pd === t.period
                ? { minHeight: 38, background: '#d4f53c', color: '#17240a' }
                : { minHeight: 38, color: '#ffffff', border: '1.5px solid rgba(255,255,255,.38)' }}>{PERIOD_LABEL(pd, owner)}</Link>
          ))}
        </div>
      </section>

      {/* A new club: the owner's set-up card, until the club is up and running */}
      {start}

      {/* Owners: the answer first */}
      {owner && (
        <section className="rounded-[20px] px-5 py-4 mb-4 flex items-center flex-wrap gap-x-4 gap-y-2" style={CARD} data-testid="money-answer" data-answer={t.answer}>
          {t.answer === 'set-costs' ? (
            <>
              <span className="text-[14px] font-bold" style={MUTED}>Making money {periodWord}?</span>
              <span className="text-[14px]" style={TEXT}>Add what the club costs to run each month and we&apos;ll answer this every day.</span>
              <Link href={`/admin/setup?${q()}#running-costs`} data-testid="money-set-costs" className="btn-main sm:w-auto sm:px-6 sm:ml-auto">Add your running costs</Link>
            </>
          ) : (
            <>
              <span aria-hidden className="inline-flex items-center justify-center rounded-full shrink-0"
                style={{ width: 36, height: 36, background: t.answer === 'yes' ? 'var(--brand-primary)' : 'var(--amber-muted)', color: t.answer === 'yes' ? 'var(--brand-primary-on)' : 'var(--busy-amber)' }}>
                {t.answer === 'yes'
                  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
                  : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 7v6M12 17h.01" /></svg>}
              </span>
              <span className="text-[14px] font-bold" style={MUTED}>Making money {periodWord}?</span>
              <span className="text-[24px] font-black" style={{ ...display, ...TEXT }}>{t.answer === 'yes' ? 'Yes' : 'Not yet'}</span>
              <span className="text-[30px] price-figure" data-testid="money-left" style={{ color: t.answer === 'yes' ? 'var(--brand-primary-text)' : 'var(--busy-amber)' }}>{signed(t.left!)}</span>
              <span className="text-[13px]" style={MUTED}>after {money(t.costs!)} running costs · <Link href={`/admin/setup?${q()}#running-costs`} className="underline">change</Link></span>
            </>
          )}
        </section>
      )}

      {/* Quick numbers */}
      <div className={`grid grid-cols-2 ${owner ? 'lg:grid-cols-4' : ''} gap-3`} data-testid="money-kpis">
        <div className="rounded-[18px] p-4" style={CARD} data-testid="money-in">
          <div className="text-[12.5px] font-bold" style={MUTED}>{owner ? 'Money in' : `Taken ${periodWord}`}</div>
          <div className="flex items-center justify-between gap-2 mt-1"><span className="text-[22px] price-figure" style={TEXT}>{money(t.money)}</span>{owner && change(t.moneyChange)}</div>
          {owner && <div className="text-[11.5px] mt-1" style={MUTED}>vs {money(t.prevMoney)} {t.prevLabel}</div>}
          {owner && hire && hire.count > 0 && <div className="text-[11.5px] mt-1 font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="money-hire">+ {money(hire.amount)} gear hire ({hire.count})</div>}
          {owner && entries && entries.count > 0 && <div className="text-[11.5px] mt-1 font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="money-entries">+ {money(entries.amount)} league and tournament entries ({entries.count})</div>}
        </div>
        <div className="rounded-[18px] p-4" style={CARD}>
          <div className="text-[12.5px] font-bold" style={MUTED}>Bookings</div>
          <div className="flex items-center justify-between gap-2 mt-1"><span className="text-[22px] price-figure" style={TEXT}>{t.bookings}</span>{owner && change(t.bookingsChange)}</div>
          {owner && <div className="text-[11.5px] mt-1" style={MUTED}>vs {t.prevBookings} {t.prevLabel}</div>}
        </div>
        {owner && (
          <div className="rounded-[18px] p-4" style={CARD}>
            <div className="text-[12.5px] font-bold" style={MUTED}>Courts full</div>
            <div className="text-[22px] price-figure mt-1" style={TEXT}>{t.full === null ? '–' : `${t.full}%`}</div>
            {t.prevFull !== null && <div className="text-[11.5px] mt-1" style={MUTED}>was {t.prevFull}% {t.prevLabel}</div>}
          </div>
        )}
        {owner && (
          <a href={owner ? `/admin?tab=analytics&${q()}#unpaid-shares` : "#owed"} className="rounded-[18px] p-4 " style={CARD} data-testid="money-owed">
            <div className="text-[12.5px] font-bold" style={MUTED}>Still owed</div>
            <div className="text-[22px] price-figure mt-1" style={{ color: owed.total > 0 ? 'var(--busy-amber)' : 'var(--text-primary)' }}>{money(owed.total)}</div>
            <div className="text-[11.5px] mt-1" style={MUTED}>{owed.count === 0 ? 'Nobody owes a share' : `${owed.count} unpaid ${owed.count === 1 ? 'share' : 'shares'}`}</div>
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 mt-3">
        {/* Bars (owners) or who owes (managers) */}
        {owner ? (
          <section className="lg:col-span-3 rounded-[20px] p-5" style={CARD} data-testid="money-bars">
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <span className="text-[15px] font-extrabold" style={TEXT}>{t.barsLabel}</span>
              <span className="text-[11.5px] font-bold inline-flex items-center gap-1.5" style={MUTED}><Dot colour="#2c5fc4" /> Now <Dot colour="var(--border)" /> Before</span>
            </div>
            <div className="mt-4 grid gap-2 sm:gap-4 items-end" style={{ gridTemplateColumns: `repeat(${t.bars.length}, minmax(0, 1fr))`, height: 170 }}>
              {t.bars.map(b => (
                <div key={b.label} className="flex gap-1 items-end h-full" title={`${b.label}: ${money(b.now)} (before ${money(b.before)})`}>
                  <div className="flex-1 rounded-t-md" style={{ height: `${Math.max(2, b.before / maxBar * 100)}%`, background: 'var(--border)' }} />
                  <div className="flex-1 rounded-t-md" style={{ height: `${Math.max(2, b.now / maxBar * 100)}%`, background: '#2c5fc4', opacity: b.partial ? 0.6 : 1 }} />
                </div>
              ))}
            </div>
            <div className="mt-2 grid gap-2 sm:gap-4 text-center text-[11px] font-bold" style={{ gridTemplateColumns: `repeat(${t.bars.length}, minmax(0, 1fr))`, ...MUTED }}>
              {t.bars.map(b => <span key={b.label} className="truncate">{b.label}</span>)}
            </div>
          </section>
        ) : (
          <section id="owed" className="lg:col-span-3 rounded-[20px] p-5 scroll-mt-24" style={CARD} data-testid="money-owed-list">
            <div className="flex items-baseline justify-between"><span className="text-[15px] font-extrabold" style={TEXT}>Who still owes</span><span className="text-[15px] font-black" style={{ color: owed.total > 0 ? 'var(--busy-amber)' : 'var(--text-primary)' }}>{money(owed.total)}</span></div>
            {owed.lines.length === 0 && <p className="text-[13px] mt-2" style={MUTED}>Everyone has paid their share.</p>}
            <div className="mt-2 flex flex-col">
              {owed.lines.map(l => (
                <div key={l.id} className="flex items-center gap-3 py-2.5" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-bold truncate" style={TEXT}>{l.who}</div>
                    <div className="text-[12px] truncate" style={MUTED}>{l.court} · {dayLabel(l.date)} {fmtClock(l.time)}</div>
                  </div>
                  <span className="text-[14px] font-extrabold shrink-0" style={{ color: 'var(--busy-amber)' }}>{money(l.amount)}</span>
                  <RemindShareButton id={l.id} name={l.who.split(' ')[0]} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* How people paid */}
        <section className="lg:col-span-2 rounded-[20px] p-5" style={CARD} data-testid="money-paid">
          <div className="flex items-baseline justify-between gap-2"><span className="text-[15px] font-extrabold" style={TEXT}>How people paid</span>{!owner && <span className="text-[11.5px] font-bold" style={MUTED}>For closing the desk</span>}</div>
          {t.paid.length === 0 ? <p className="text-[13px] mt-2" style={MUTED}>Nothing paid {periodWord} yet.</p> : (
            <>
              <div className="flex h-3 rounded-full overflow-hidden gap-[2px] mt-3">
                {t.paid.map(p => <div key={p.kind} style={{ width: `${p.amount / paidTotal * 100}%`, background: PAY_COLOUR[p.kind] }} />)}
              </div>
              <div className="mt-3 flex flex-col gap-2">
                {t.paid.map(p => (
                  <div key={p.kind} className="flex justify-between gap-3 text-[14px]" data-testid={`paid-${p.kind}`}>
                    <span className="inline-flex items-center gap-1.5" style={TEXT}><Dot colour={PAY_COLOUR[p.kind]} /> {PAY_LABEL[p.kind]}{!owner && p.kind === 'desk' ? ' — should be in the till' : ''}</span>
                    <span className="font-bold" style={TEXT}>{money(p.amount)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          <p className="text-[11.5px] mt-3" style={MUTED}>Gift cards and session credits count when they&apos;re used, not when they&apos;re bought.</p>
        </section>

        {/* Where bookings came from */}
        <section className="lg:col-span-3 rounded-[20px] p-5" style={CARD} data-testid="money-sources">
          <span className="text-[15px] font-extrabold" style={TEXT}>Where {t.period === 'today' ? 'today\'s' : 'the'} bookings came from</span>
          {t.sources.length === 0 ? <p className="text-[13px] mt-2" style={MUTED}>No bookings {periodWord} yet.</p> : (
            <div className="mt-3 grid items-center gap-x-3 gap-y-2.5 text-[14px]" style={{ gridTemplateColumns: 'minmax(0, 130px) minmax(0, 1fr) 40px' }}>
              {t.sources.map(s => (
                <div key={s.source} className="contents" data-testid={`source-${s.source}`}>
                  <span className="truncate" style={MUTED}>{SOURCE_LABEL[s.source]}</span>
                  <div className="h-2.5 rounded-full" style={{ width: `${Math.max(4, s.count / maxSource * 100)}%`, background: '#2c5fc4' }} />
                  <span className="text-right font-bold" style={TEXT}>{s.count}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {owner ? (
          <section className="lg:col-span-2 rounded-[20px] p-5" style={CARD} data-testid="money-deeper">
            <span className="text-[15px] font-extrabold" style={TEXT}>Go deeper</span>
            <div className="mt-2 flex flex-col">
              {([
                ['Numbers for investors: how full, per court hour, players, budget', `/admin/numbers?${q()}`],
                ['Who still owes, and remind them', `/admin?tab=analytics&${q()}#unpaid-shares`],
                ['Busy times: how full, hour by hour', `/admin?tab=analytics&${q()}`],
                ['What each court earns', `/admin/courts?${q()}`],
                ['Takings: courts, top players, Excel and PDF', `/admin?tab=reports&${q()}`],
                ['Monthly report', `/admin/report?${q()}`],
                ['Fee statement', `/admin/fees?${q()}`],
              ] as const).map(([label, href]) => (
                <Link key={href} href={href} className="flex items-center justify-between py-2.5 text-[14px] font-bold" style={{ ...TEXT, borderTop: '1px solid var(--border)' }}>{label}<span aria-hidden style={{ color: 'var(--text-subtle)' }}>›</span></Link>
              ))}
            </div>
          </section>
        ) : (
          <p className="lg:col-span-2 text-[12.5px] self-center px-1" style={MUTED}>Months, running costs, profit, payouts and prices stay with the investor.</p>
        )}
      </div>

      {owner && idea && (
        <Link href={`/admin/suggestions?${q()}`} className="mt-3 rounded-[18px] px-5 py-4 flex items-center justify-between gap-4" data-testid="money-idea"
          style={{ background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)', color: '#ffffff' }}>
          <span className="min-w-0"><b>One idea:</b> {idea.title}</span>
          <span className="text-[13px] font-extrabold shrink-0" style={{ color: '#dbe7ff' }}>See suggestions</span>
        </Link>
      )}
    </div>
  )
}
