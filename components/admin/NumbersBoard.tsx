import Link from 'next/link'
import ClubPicker from '@/components/ui/ClubPicker'
import type { CurrencyCode } from '@/lib/currency'
import Glyph from '@/components/ui/Glyph'
import { HERO_BG } from '@/components/ui/PageHero'
import { NUMBERS_PERIODS, type Numbers, type NumbersPeriod } from '@/lib/numbers'

const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const MUTED = { color: 'var(--text-muted)' } as const
const TEXT = { color: 'var(--text-primary)' } as const
const CAP = 'text-[11px] font-extrabold uppercase'
const capStyle = { letterSpacing: '0.12em', color: 'var(--text-subtle)' } as const
const UP = '#0f9d6b', DOWN = 'var(--busy-amber)'
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const hourShort = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`
// One blue, light to dark, for "how full" (sequential)
const heatBg = (v: number | null) => (v == null ? 'transparent' : `color-mix(in srgb, #3f8ce0 ${Math.round(12 + v * 0.88)}%, var(--bg-raised))`)
const heatFg = (v: number | null) => (v != null && v >= 55 ? '#ffffff' : 'var(--text-primary)')

// The club investor dashboard: six headline numbers, how full the courts are, where the money comes from, revenue
// against budget, and whether new players stick.
export default function NumbersBoard({ n, clubs, venueSlug, clubName, currency, budgetReady, setupReady = false, investor = true }: {
  n: Numbers; clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; currency: CurrencyCode; budgetReady: boolean; setupReady?: boolean
  /** false: a manager. No profit or payback, and no links to set a budget (that is the investor's). */ investor?: boolean
}) {
  const sign = currency === 'zar' ? 'R' : '$'
  const money = (v: number) => `${v < 0 ? '−' : ''}${sign}${Math.abs(v) >= 10000 ? `${(Math.abs(v) / 1000).toFixed(1)}k` : Math.abs(v).toLocaleString('en-NZ', { maximumFractionDigits: 0 })}`
  const q = (extra: Record<string, string> = {}) => new URLSearchParams({ venue: venueSlug, ...extra }).toString()
  // This month so far is compared with the same days last month (lib/numbers.ts spansFor).
  const than = n.before ? (n.period === 'month' ? `at this point in ${n.before.label}` : n.before.label) : ''
  const delta = (c: number | null, unit: '%' | ' pts' | '$', good = true) => c == null || c === 0 ? null : (
    <span className="font-extrabold whitespace-nowrap" style={{ color: (c > 0) === good ? UP : DOWN }}>{c > 0 ? '▲' : '▼'} {unit === '$' ? `${sign}${Math.abs(c).toFixed(2)}` : `${Math.abs(c)}${unit}`}</span>
  )
  const tile = (testId: string, cap: string, big: string, sub: React.ReactNode, extra?: React.ReactNode) => (
    <section className="rounded-[20px] p-4 lg:p-5 min-w-0" style={CARD} data-testid={testId}>
      <div className={CAP} style={capStyle}>{cap}</div>
      <div className="font-black leading-none mt-2 text-[28px] lg:text-[32px] price-figure" style={{ ...TEXT, letterSpacing: '-0.03em' }}>{big}</div>
      <div className="text-[12.5px] mt-2 leading-snug" style={MUTED}>{sub}</div>
      {extra}
    </section>
  )
  const o = n.occupancy
  const maxStream = Math.max(1, ...n.revenue.streams.map(s => s.amount))
  const budgetLink = <Link href={`/admin/setup?${q({ open: 'budget' })}`} className="font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="numbers-set-budget">Set a budget</Link>

  // Revenue against budget: one line for actual, a dashed line for the plan (same scale, one axis)
  const W = 560, H = 200, xs = (k: number) => 40 + k * (W - 70) / Math.max(1, n.series.length - 1)
  const top = Math.max(1, ...n.series.map(s => Math.max(s.actual, s.budget ?? 0))) * 1.12
  const ys = (v: number) => H - 26 - v / top * (H - 46)
  const path = (vals: (number | null)[]) => vals.map((v, k) => v == null ? '' : `${k && vals[k - 1] != null ? 'L' : 'M'}${xs(k).toFixed(1)},${ys(v).toFixed(1)}`).join('')
  const ticks = [0, 0.5, 1].map(f => top / 1.12 * f)

  return (
    <div className="w-full max-w-[1100px] mx-auto" data-testid="numbers">
      {/* The big blue header: what came in, how that compares, and the budget. The page's name is there for screen readers. */}
      <section className="rounded-[24px] px-5 pt-5 pb-5 sm:px-6" style={{ background: HERO_BG, boxShadow: 'var(--shadow-float)', color: '#ffffff' }} data-testid="page-hero">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[11px] font-black uppercase min-w-0" style={{ letterSpacing: '0.16em', color: '#cfe0ff', border: 'none', padding: 0, lineHeight: 1.5 }}><span className="sr-only">Numbers: </span>{n.period === 'month' ? `${n.span.label.split(' ')[0]} so far` : n.span.label}{clubs.length > 1 ? '' : ` \u00b7 ${clubName}`}</h1>
          <a href={`/api/admin/numbers?${q({ p: n.period, format: 'csv' })}`} className="rounded-full px-3.5 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 shrink-0" style={{ minHeight: 36, background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.24)', color: '#ffffff' }} data-testid="numbers-download"><Glyph name="download" size={14} />Download</a>
        </div>
        <div data-testid="numbers-revenue">
          <div className="font-black leading-none mt-2 price-figure" style={{ fontSize: 'clamp(42px, 13vw, 56px)', letterSpacing: '-0.04em', color: '#ffffff' }}>{money(n.revenue.total)}<span style={{ color: '#d4f53c' }}>.</span></div>
          <p className="text-[13.5px] mt-2.5" style={{ color: '#d6e4ff' }}><b style={{ color: '#ffffff' }}>Revenue</b>{n.revenue.change == null || !n.before ? '' : n.revenue.change === 0 ? ` \u00b7 the same as ${than}` : ` \u00b7 ${Math.abs(n.revenue.change)}% ${n.revenue.change > 0 ? 'more' : 'less'} than ${than}`}</p>
          {n.revenue.vsBudget != null
            ? <p className="text-[13px] font-extrabold mt-2" style={{ color: '#d4f53c' }}>{Math.abs(n.revenue.vsBudget)}% {n.revenue.vsBudget >= 0 ? 'ahead of' : 'behind'} budget</p>
            : budgetReady && investor ? <Link href={`/admin/setup?${q({ open: 'budget' })}`} className="inline-flex items-center text-[13px] font-extrabold mt-1 min-h-[32px]" style={{ color: '#d4f53c' }} data-testid="numbers-set-budget">Set a budget ›</Link> : null}
        </div>
      </section>
      {clubs.length > 1 && <div className="mt-3"><ClubPicker choices={clubs} current={venueSlug} hrefPrefix={`/admin/numbers?p=${n.period}&venue=`} /></div>}
      <div role="group" aria-label="Period" className="flex sm:gap-1 rounded-full p-1 mt-3 w-full sm:w-auto sm:inline-flex" style={{ background: 'var(--bg-raised)' }} data-testid="numbers-periods">
        {NUMBERS_PERIODS.map(p => (
          <Link key={p.key} href={`/admin/numbers?${q({ p: p.key })}`} aria-current={p.key === n.period ? 'true' : undefined} data-testid={`numbers-${p.key}`}
            className="flex-1 sm:flex-none rounded-full px-0.5 sm:px-3.5 text-[12.5px] sm:text-[13px] font-bold inline-flex items-center justify-center whitespace-nowrap"
            style={{ minHeight: 36, background: p.key === n.period ? '#d4f53c' : 'transparent', color: p.key === n.period ? '#17240a' : 'var(--text-muted)' }}>{p.label}</Link>
        ))}
      </div>

      <div className={`grid grid-cols-2 ${n.profit ? 'lg:grid-cols-5 [&>:last-child]:col-span-2 lg:[&>:last-child]:col-span-1' : 'lg:grid-cols-4'} gap-3 mt-4`}>
        {tile('numbers-full', 'Courts full', o.pct == null ? '–' : `${o.pct}%`, <>Peak {o.peak ?? '–'}% · off-peak {o.offPeak ?? '–'}% {delta(o.change, ' pts')}</>,
          <div className="h-2 rounded-full mt-2.5 overflow-hidden" style={{ background: 'var(--bg-raised)' }}><div className="h-full rounded-full" style={{ width: `${o.pct ?? 0}%`, background: 'var(--brand-primary)' }} /></div>)}
        {tile('numbers-per-hour', 'Per court hour', n.perHour.value == null ? '–' : `${sign}${n.perHour.value.toFixed(2)}`, <>{delta(n.perHour.change, '$')} {o.openHours.toLocaleString('en-NZ')} court hours open</>)}
        {tile('numbers-players', 'Active players', String(n.players.active), <>{delta(n.players.change, '%')} {n.players.fresh} new</>)}
        {tile('numbers-back', 'Come back', n.comeBack.pct == null ? '–' : `${n.comeBack.pct}%`, <>Played 2+ times {delta(n.comeBack.change, ' pts')}</>)}
        {n.profit && tile('numbers-profit', 'Profit', n.profit.value == null ? '–' : money(n.profit.value), n.profit.value == null
          ? <Link href={`/admin/setup?${q({ open: 'running-costs' })}`} className="font-bold" style={{ color: 'var(--brand-primary-text)' }}>Add running costs</Link>
          : <>After costs {money(n.profit.costs ?? 0)} and fees {money(n.profit.fees)}{n.profit.margin != null ? <> · <span className="font-extrabold" style={{ color: n.profit.margin >= 0 ? UP : DOWN }}>{n.profit.margin}% margin</span></> : null}</>)}
      </div>

      {/* Paying back the club (option A): a lime ring for how much of the set-up cost is back, when it's all back, and the
          return a year. Needs the set-up cost (Club settings → Budget) and running costs. */}
      {n.payback ? (() => {
        const p = n.payback, R = 38, C = 2 * Math.PI * R, shown = Math.min(100, p.pct)
        const setupHref = `/admin/setup?${q({ open: 'budget' })}`
        const row = (label: string, value: React.ReactNode, testId?: string) => (
          <div className="flex items-baseline justify-between gap-3 py-2.5 text-[14px]" style={{ borderTop: '1px solid var(--border)' }}>
            <span style={MUTED}>{label}</span><b className="text-right" style={TEXT} data-testid={testId}>{value}</b></div>)
        return (
          <section className="rounded-[20px] p-5 mt-3 min-w-0" style={CARD} data-testid="numbers-payback">
            <span className={CAP} style={capStyle}>Paying back the club</span>
            {!p.ready ? (
              <p className="text-[13.5px] mt-3" style={MUTED}>Set up for {money(p.cost)}. <Link href={`/admin/setup?${q({ open: 'running-costs' })}`} className="font-bold" style={{ color: 'var(--brand-primary-text)' }}>Add running costs</Link> to see how much is paid back.</p>
            ) : (<>
              <div className="flex items-center gap-4 mt-3">
                <svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label={`${p.pct}% paid back`} className="shrink-0">
                  <circle cx="46" cy="46" r={R} fill="none" stroke="var(--bg-raised)" strokeWidth="10" />
                  {shown > 0 && <circle cx="46" cy="46" r={R} fill="none" stroke="var(--lime-text)" strokeWidth="10" strokeLinecap="round" strokeDasharray={C.toFixed(1)} strokeDashoffset={(C * (1 - shown / 100)).toFixed(1)} transform="rotate(-90 46 46)" />}
                  <text x="46" y="52" textAnchor="middle" fontSize="20" fontWeight="900" fill="var(--text-primary)" data-testid="payback-pct">{p.pct}%</text>
                </svg>
                <div className="min-w-0">
                  <div className="text-[22px] font-black leading-tight" style={TEXT} data-testid="payback-back">{money(Math.max(0, p.back))} <span className="text-[14px] font-semibold" style={MUTED}>of {money(p.cost)} back</span></div>
                  <div className="text-[13.5px] mt-1" style={MUTED} data-testid="payback-when">
                    {p.monthsLeft === 0 ? <b style={{ color: 'var(--lime-text)' }}>All paid back</b>
                      : p.by ? <>Paid back by <b style={TEXT}>{p.by}</b><br />{p.monthsLeft} {p.monthsLeft === 1 ? 'month' : 'months'} to go</>
                      : p.monthly == null ? 'Too early to say: needs one full month'
                      : 'Not paying back yet at this profit'}
                  </div>
                </div>
              </div>
              <div className="mt-3">
                {row('Return a year', p.yearly == null ? '–' : <span style={{ color: p.yearly >= 0 ? 'var(--lime-text)' : DOWN }}>{p.yearly}%</span>, 'payback-yearly')}
                {row('Profit a month (last 3 months)', p.monthly == null ? '–' : money(p.monthly))}
                {row('Set up for', <>{money(p.cost)} · <Link href={setupHref} className="font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="payback-change">Change</Link></>)}
              </div>
              <p className="text-[11.5px] mt-2" style={MUTED}>Counts profit since {p.since ?? 'the club joined PadelTech'}{p.before > 0 ? `, plus ${money(p.before)} from before` : ''}.</p>
            </>)}
          </section>
        )
      })() : setupReady ? (
        <section className="rounded-[20px] p-5 mt-3 flex items-center justify-between gap-3 flex-wrap" style={CARD} data-testid="numbers-payback-empty">
          <div><span className={CAP} style={capStyle}>Paying back the club</span><p className="text-[13.5px] mt-1" style={MUTED}>See how much of the set-up cost is back, and when it will all be back.</p></div>
          <Link href={`/admin/setup?${q({ open: 'budget' })}`} className="rounded-full px-4 text-[13px] font-extrabold inline-flex items-center" style={{ minHeight: 40, border: '1.5px solid var(--border)', ...TEXT }} data-testid="numbers-add-setup">Add what the club cost to set up</Link>
        </section>
      ) : null}

      <div className="grid lg:grid-cols-[1.25fr_1fr] gap-3 mt-3 items-start">
        <section className="rounded-[20px] p-5 min-w-0" style={CARD} data-testid="numbers-heat">
          <div className="flex items-baseline justify-between gap-2"><span className={CAP} style={capStyle}>How full the courts are</span><span className="text-[12px]" style={MUTED}>% of court time booked</span></div>
          <div className="hidden sm:block overflow-x-auto mt-3">
            <table className="border-separate" style={{ borderSpacing: 3 }}>
              <thead><tr><th />{o.hours.map(h => <th key={h} className="text-[10.5px] font-bold" style={MUTED}>{hourShort(h)}</th>)}</tr></thead>
              <tbody>{DAYS.map((d, wd) => (
                <tr key={d}><th className="text-[11px] font-bold text-right pr-1" style={MUTED}>{d}</th>
                  {o.heat[wd].map((v, k) => <td key={k} title={`${d} ${hourShort(o.hours[k])}: ${v ?? '–'}%`} className="text-center text-[10px] font-bold rounded-[5px]" style={{ width: 34, height: 24, background: heatBg(v), color: heatFg(v) }}>{v ?? ''}</td>)}
                </tr>))}</tbody>
            </table>
          </div>
          <div className="grid gap-2 mt-3 sm:mt-2" data-testid="numbers-stretches">
            {n.busiest && <div className="flex items-center gap-2 text-[13.5px]" style={TEXT}><span className="w-2.5 h-2.5 rounded-full" style={{ background: '#3f8ce0' }} />Busiest: {n.busiest.label}<span className="ml-auto font-extrabold">{n.busiest.pct}%</span></div>}
            {n.quietest && <div className="flex items-center gap-2 text-[13.5px]" style={TEXT}><span className="w-2.5 h-2.5 rounded-full" style={{ background: 'color-mix(in srgb, #3f8ce0 20%, var(--bg-raised))', border: '1px solid var(--border)' }} />Quietest: {n.quietest.label}<span className="ml-auto font-extrabold">{n.quietest.pct}%</span></div>}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[13px]" style={TEXT} data-testid="numbers-courts">{o.perCourt.map(c => <span key={c.id}>{c.name} · <b>{c.pct ?? '–'}%</b></span>)}</div>
        </section>
        <section className="rounded-[20px] p-5 min-w-0" style={CARD} data-testid="numbers-streams">
          <span className={CAP} style={capStyle}>Where the money comes from</span>
          <div className="mt-3 grid gap-3">
            {n.revenue.streams.length ? n.revenue.streams.map(s => (
              <div key={s.key}>
                <div className="flex text-[13.5px]" style={TEXT}><span>{s.label}</span><span className="ml-auto font-extrabold">{money(s.amount)}</span><span className="w-11 text-right" style={MUTED}>{n.revenue.total > 0 ? Math.round(s.amount / n.revenue.total * 100) : 0}%</span></div>
                <div className="h-2 rounded-full mt-1.5 overflow-hidden" style={{ background: 'var(--bg-raised)' }}><div className="h-full rounded-full" style={{ width: `${s.amount / maxStream * 100}%`, background: '#3f8ce0' }} /></div>
              </div>)) : <p className="text-[13px]" style={MUTED}>No money in yet for this period.</p>}
          </div>
          <p className="text-[12px] mt-3" style={MUTED}>Gift cards and session credits count when they&apos;re used on a game, so nothing is counted twice.</p>
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-3 mt-3">
        <section className="rounded-[20px] p-5 min-w-0" style={CARD} data-testid="numbers-budget">
          <div className="flex items-baseline justify-between gap-2 flex-wrap"><span className={CAP} style={capStyle}>Revenue against budget</span>
            <span className="text-[12px] flex items-center gap-3" style={MUTED}><span><span className="inline-block w-4 align-middle" style={{ borderTop: '2.5px solid var(--brand-primary)' }} /> Actual</span><span><span className="inline-block w-4 align-middle" style={{ borderTop: '2px dashed var(--text-subtle)' }} /> Budget</span></span></div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full mt-2" role="img" aria-label="Revenue against budget, last six months">
            {ticks.map(t => <g key={t}><line x1="40" x2={W - 20} y1={ys(t)} y2={ys(t)} stroke="var(--border)" /><text x="0" y={ys(t) + 4} fontSize="10" fill="var(--text-subtle)">{money(t)}</text></g>)}
            <path d={path(n.series.map(s => s.budget))} fill="none" stroke="var(--text-subtle)" strokeWidth="2" strokeDasharray="5 5" />
            <path d={path(n.series.map(s => s.actual))} fill="none" stroke="var(--brand-primary)" strokeWidth="2.5" />
            {n.series.map((s, k) => <g key={s.month}><circle cx={xs(k)} cy={ys(s.actual)} r="4.5" fill="var(--brand-primary)" stroke="var(--bg-surface)" strokeWidth="2"><title>{`${s.label}: ${money(s.actual)}${s.budget != null ? ` (budget ${money(s.budget)})` : ''}`}</title></circle>
              <text x={xs(k)} y={H - 6} fontSize="11" textAnchor="middle" fill="var(--text-subtle)">{s.label}</text></g>)}
          </svg>
          {!n.series.some(s => s.budget != null) && <p className="text-[12.5px]" style={MUTED}>No budget yet. {!investor ? 'The investor can set one.' : budgetReady ? budgetLink : 'Budgets need the 081 database change.'}</p>}
        </section>
        <section className="rounded-[20px] p-5 min-w-0" style={CARD} data-testid="numbers-cohorts">
          <div className="flex items-baseline justify-between gap-2"><span className={CAP} style={capStyle}>Do new players stick?</span><span className="text-[12px]" style={MUTED}>Still playing after…</span></div>
          <div className="overflow-x-auto"><table className="border-separate mt-2 text-[13px]" style={{ borderSpacing: 4 }}>
            <thead><tr>{['Started', 'Players', 'Month 1', 'Month 2', 'Month 3'].map(h => <th key={h} className="text-[11px] font-bold px-2 text-center first:text-left" style={MUTED}>{h}</th>)}</tr></thead>
            <tbody>{n.cohorts.map(c => <tr key={c.month}><td className="font-bold pr-2" style={TEXT}>{c.label}</td><td className="text-center font-extrabold" style={TEXT}>{c.players}</td>
              {c.kept.map((v, k) => <td key={k} className="text-center font-extrabold rounded-[6px] px-3 py-1.5" style={{ background: heatBg(v), color: v == null ? 'var(--text-subtle)' : heatFg(v) }}>{v == null ? '–' : `${v}%`}</td>)}</tr>)}</tbody>
          </table></div>
          <div className="grid grid-cols-2 gap-3 mt-3">
            <div><div className={CAP} style={capStyle}>Member churn</div><div className="text-[22px] font-black mt-1" style={TEXT} data-testid="numbers-churn">{n.memberChurn == null ? '–' : `${n.memberChurn}%`}</div></div>
            <div><div className={CAP} style={capStyle}>Cancellations</div><div className="text-[22px] font-black mt-1" style={TEXT}>{n.cancellations == null ? '–' : `${n.cancellations}%`} <span className="text-[12px] font-bold" style={MUTED}>of bookings</span></div></div>
          </div>
        </section>
      </div>
    </div>
  )
}
