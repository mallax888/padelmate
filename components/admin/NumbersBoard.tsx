import Link from 'next/link'
import ClubPicker from '@/components/ui/ClubPicker'
import type { CurrencyCode } from '@/lib/currency'
import { BarRow, BigFigure, BlueCard, BlueSwitch, FigureRow, LinkRow, Note, PageHead, QuietLink, Rows, Section, Stat, SURFACE, blueWords } from '@/components/ui/PageParts'
import { rangeWords } from '@/lib/report-rules'
import { NUMBERS_PERIODS, type Numbers, type NumbersPeriod } from '@/lib/numbers'

const MUTED = { color: 'var(--text-muted)' } as const
const TEXT = { color: 'var(--text-primary)' } as const
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const hourShort = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`
// One blue, light to dark, for "how full" (sequential)
const heatBg = (v: number | null) => (v == null ? 'transparent' : `color-mix(in srgb, #3f8ce0 ${Math.round(12 + v * 0.88)}%, var(--bg-raised))`)
const heatFg = (v: number | null) => (v != null && v >= 55 ? '#ffffff' : 'var(--text-primary)')

// How full the courts are: paler to deeper blue, the same four in light and dark mode, measured against the club's own
// busiest hour so a quiet month still shows when people play. An hour with no games is plain grey.
const BUSY = [['#d3e3fb', '#15233b'], ['#97bcf3', '#15233b'], ['#3a73dc', '#ffffff'], ['#1b48a6', '#ffffff']] as const
const NO_GAMES = 'color-mix(in srgb, var(--text-subtle) 16%, var(--bg-surface))'
const busyLook = (v: number | null, most: number) => { if (v == null) return { background: 'transparent' }; if (v <= 0 || most <= 0) return { background: NO_GAMES }; const [background, color] = BUSY[Math.min(3, Math.ceil(v / most * 4) - 1)]; return { background, color } }

// The club investor dashboard: six headline numbers, how full the courts are, where the money comes from, revenue
// against budget, and whether new players stick.
export default function NumbersBoard({ n, clubs, venueSlug, clubName, currency, budgetReady, setupReady = false, investor = true }: {
  n: Numbers; clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; currency: CurrencyCode; budgetReady: boolean; setupReady?: boolean
  /** false: a manager. No profit or payback, and no links to set a budget (that is the investor's). */ investor?: boolean
}) {
  const sign = currency === 'zar' ? 'R' : '$'
  const figure = (v: number, cents: number) => `${v < 0 ? '−' : ''}${sign}${Math.abs(v).toLocaleString('en-NZ', { minimumFractionDigits: cents, maximumFractionDigits: cents })}`
  const money = (v: number) => figure(v, 2), whole = (v: number) => figure(v, 0) // to the cent where it was paid; whole dollars for sums worked out over months
  const short = (v: number) => (v >= 10000 ? `${sign}${Math.round(v / 1000)}k` : whole(v)) // the chart's side only
  const q = (extra: Record<string, string> = {}) => new URLSearchParams({ venue: venueSlug, ...extra }).toString()
  // This month so far is compared with the same days last month (lib/numbers.ts spansFor).
  const than = n.before ? (n.period === 'month' ? `at this point in ${n.before.label}` : n.before.label) : ''
  const than1 = n.before ? n.before.label : 'before'
  // "2 points more than Nov": plain words, no arrows or colours to work out.
  const change = (c: number | null, words: (n: number) => string) => (c == null ? null : c === 0 ? 'No change' : `${words(Math.abs(c))} ${c > 0 ? 'more' : 'less'} than ${than1}`)
  const o = n.occupancy, most = Math.max(0, ...o.heat.flat().map(v => v ?? 0))
  const budgetLink = <Link href={`/admin/setup?${q({ open: 'budget' })}`} className="font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="numbers-set-budget">Set a budget</Link>

  // Revenue against budget: one line for actual, a dashed line for the plan (same scale, one axis)
  const W = 560, H = 210, xs = (k: number) => 62 + k * (W - 96) / Math.max(1, n.series.length - 1)
  const top = Math.max(1, ...n.series.map(s => Math.max(s.actual, s.budget ?? 0))) * 1.12
  const ys = (v: number) => H - 32 - v / top * (H - 52)
  const path = (vals: (number | null)[]) => vals.map((v, k) => v == null ? '' : `${k && vals[k - 1] != null ? 'L' : 'M'}${xs(k).toFixed(1)},${ys(v).toFixed(1)}`).join('')
  const ticks = [0, 0.5, 1].map(f => top / 1.12 * f)

  const setupLink = (open: string) => `/admin/setup?${q({ open })}`
  const profitMissing = !!n.profit && n.profit.value == null
  return (
    <div className="w-full" data-testid="numbers">
      <PageHead title="Numbers" sub={<>{clubs.length > 1 ? '' : `${clubName}, `}{rangeWords(n.span, n.span.to)}</>}
        right={<QuietLink plain href={`/api/admin/numbers?${q({ p: n.period, format: 'csv' })}`} testId="numbers-download">Download</QuietLink>} />
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venueSlug} hrefPrefix={`/admin/numbers?p=${n.period}&venue=`} />}
      <BlueCard testId="page-hero">
        <div data-testid="numbers-revenue">
          <p className="text-[13.5px] font-bold" style={blueWords}>Revenue {n.period === 'month' ? 'this month so far' : `in ${n.span.label}`}</p>
          <BigFigure>{money(n.revenue.total)}</BigFigure>
          <p className="text-[13.5px] font-semibold mt-1.5" style={blueWords}>{n.revenue.change == null || !n.before ? 'Everything the club took' : n.revenue.change === 0 ? `The same as ${than}` : `${Math.abs(n.revenue.change)}% ${n.revenue.change > 0 ? 'more' : 'less'} than ${than}`}</p>
          {n.revenue.vsBudget != null
            ? <p className="text-[13.5px] font-extrabold mt-1" style={{ color: '#d4f53c' }}>{Math.abs(n.revenue.vsBudget)}% {n.revenue.vsBudget >= 0 ? 'ahead of' : 'behind'} budget</p>
            : null}
        </div>
        <BlueSwitch label="Period" testId="numbers-periods" items={NUMBERS_PERIODS.map(p => ({ key: p.key, label: p.label, href: `/admin/numbers?${q({ p: p.key })}`, on: p.key === n.period, testId: `numbers-${p.key}` }))} />
      </BlueCard>

      <div className={`grid grid-cols-2 ${n.profit && !profitMissing ? 'lg:grid-cols-5 [&>:last-child]:col-span-2 lg:[&>:last-child]:col-span-1' : 'lg:grid-cols-4'} gap-2 lg:gap-3 mt-3`}>
        <Stat testId="numbers-full" label="Courts full" value={o.pct == null ? '–' : `${o.pct}%`} note={<>Peak {o.peak ?? '–'}%, off-peak {o.offPeak ?? '–'}%{o.change ? <span className="block">{change(o.change, v => `${v} ${v === 1 ? 'point' : 'points'}`)}</span> : null}</>} />
        <Stat testId="numbers-per-hour" label="Per court hour" value={n.perHour.value == null ? '–' : `${sign}${n.perHour.value.toFixed(2)}`} note={change(n.perHour.change, v => `${sign}${v.toFixed(2)}`) ?? `${o.openHours.toLocaleString('en-NZ')} court hours open`} />
        <Stat testId="numbers-players" label="Active players" value={n.players.active.toLocaleString('en-NZ')} note={<>{n.players.fresh} new{n.players.change ? <span className="block">{change(n.players.change, v => `${v}%`)}</span> : null}</>} />
        <Stat testId="numbers-back" label="Come back" value={n.comeBack.pct == null ? '–' : `${n.comeBack.pct}%`} note={<>Played 2 or more times{n.comeBack.change ? <span className="block">{change(n.comeBack.change, v => `${v} ${v === 1 ? 'point' : 'points'}`)}</span> : null}</>} />
        {n.profit && !profitMissing && <Stat testId="numbers-profit" label="Profit" value={money(n.profit.value!)} note={<>After costs {money(n.profit.costs ?? 0)} and fees {money(n.profit.fees)}{n.profit.margin != null ? `, ${n.profit.margin}% margin` : ''}</>} />}
      </div>

      <div className="grid lg:grid-cols-[1.25fr_1fr] lg:gap-x-4 items-start">
        <Section title="How full the courts are" testId="numbers-heat">
          <div className="hidden sm:block rounded-[18px] p-4 mb-2.5 overflow-x-auto" style={SURFACE}>
            <table className="border-separate w-full" style={{ borderSpacing: 3 }}>
              <thead><tr><th />{o.hours.map(h => <th key={h} className="text-[10.5px] font-bold" style={MUTED}>{hourShort(h)}</th>)}</tr></thead>
              <tbody>{DAYS.map((d, wd) => (
                <tr key={d}><th className="text-[11px] font-bold text-right pr-1" style={MUTED}>{d}</th>
                  {o.heat[wd].map((v, k) => <td key={k} title={`${d} ${hourShort(o.hours[k])}: ${v == null ? 'closed' : `${v}% full`}`} data-pct={v ?? 'closed'} className="text-center text-[11px] font-bold rounded-[6px]" style={{ minWidth: 22, height: 26, ...busyLook(v, most) }}>{v || ''}</td>)}
                </tr>))}</tbody>
            </table>
            {most > 0 && (
              <div className="flex items-center justify-end gap-[5px] mt-2.5 text-[12px] font-bold" style={MUTED} data-testid="numbers-heat-key">
                <span className="mr-0.5">Quiet</span>{[NO_GAMES, ...BUSY.map(x => x[0])].map(c => <i key={c} aria-hidden className="rounded-[4px]" style={{ width: 22, height: 12, background: c }} />)}<span className="ml-0.5">Busiest, {most}% full</span>
              </div>
            )}
          </div>
          <Rows testId="numbers-courts">{o.perCourt.map(c => <BarRow key={c.id} label={c.name} pct={c.pct} />)}</Rows>
          <Note testId="numbers-stretches">{n.busiest && <>Busiest: {n.busiest.label}, {n.busiest.pct}% full. </>}{n.quietest && <>Quietest: {n.quietest.label}, {n.quietest.pct}%.</>}</Note>
        </Section>
        <div className="min-w-0">
          <Section title="Where the money comes from" testId="numbers-streams">
            <Rows>{n.revenue.streams.length ? n.revenue.streams.map(s => <FigureRow key={s.key} label={s.label} sub={`${n.revenue.total > 0 ? Math.round(s.amount / n.revenue.total * 100) : 0}% of the total`} value={money(s.amount)} />) : <p className="text-[13.5px] px-4 py-4" style={MUTED}>No money in yet for this period.</p>}</Rows>
            <Note>Gift cards and session credits count when they&apos;re used on a game, so nothing is counted twice.</Note>
          </Section>
          {(profitMissing || (!n.payback && setupReady)) && (
            <Section title="Profit and payback">
              <Rows>
                {profitMissing && <LinkRow testId="numbers-profit" href={setupLink('running-costs')} title="Add your running costs" sub="To see your profit" />}
                {!n.payback && setupReady && <div data-testid="numbers-payback-empty"><LinkRow testId="numbers-add-setup" href={setupLink('budget')} title="Add what the club cost to set up" sub="To see how much is back, and when it all will be" /></div>}
              </Rows>
            </Section>
          )}
      {n.payback ? (() => {
        const p = n.payback, R = 38, C = 2 * Math.PI * R, shown = Math.min(100, p.pct)
        const setupHref = setupLink('budget')
        const row = (label: string, value: React.ReactNode, testId?: string) => (
          <div className="flex items-baseline justify-between gap-3 py-2.5 text-[14px]" style={{ borderTop: '1px solid var(--border)' }}>
            <span style={MUTED}>{label}</span><b className="text-right" style={TEXT} data-testid={testId}>{value}</b></div>)
        return (
          <Section title="Paying back the club" testId="numbers-payback"><div className="rounded-[18px] p-4" style={SURFACE}>
            {!p.ready ? (
              <p className="text-[13.5px]" style={MUTED}>Set up for {whole(p.cost)}. <Link href={setupLink('running-costs')} className="font-bold" style={{ color: 'var(--brand-primary-text)' }}>Add running costs</Link> to see how much is paid back.</p>
            ) : (<>
              <div className="flex items-center gap-4">
                <svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label={`${p.pct}% paid back`} className="shrink-0">
                  <circle cx="46" cy="46" r={R} fill="none" stroke="var(--bg-raised)" strokeWidth="10" />
                  {shown > 0 && <circle cx="46" cy="46" r={R} fill="none" stroke="var(--lime-text)" strokeWidth="10" strokeLinecap="round" strokeDasharray={C.toFixed(1)} strokeDashoffset={(C * (1 - shown / 100)).toFixed(1)} transform="rotate(-90 46 46)" />}
                  <text x="46" y="52" textAnchor="middle" fontSize="20" fontWeight="900" fill="var(--text-primary)" data-testid="payback-pct">{p.pct}%</text>
                </svg>
                <div className="min-w-0">
                  <div className="text-[22px] font-black leading-tight" style={TEXT} data-testid="payback-back">{whole(Math.max(0, p.back))} <span className="text-[14px] font-semibold" style={MUTED}>of {whole(p.cost)} back</span></div>
                  <div className="text-[13.5px] mt-1" style={MUTED} data-testid="payback-when">
                    {p.monthsLeft === 0 ? <b style={{ color: 'var(--lime-text)' }}>All paid back</b>
                      : p.by ? <>Paid back by <b style={TEXT}>{p.by}</b><br />{p.monthsLeft} {p.monthsLeft === 1 ? 'month' : 'months'} to go</>
                      : p.monthly == null ? 'Too early to say: needs one full month'
                      : 'Not paying back yet at this profit'}
                  </div>
                </div>
              </div>
              <div className="mt-3">
                {row('Return a year', p.yearly == null ? '–' : <span style={{ color: p.yearly >= 0 ? 'var(--lime-text)' : 'var(--brand-crimson)' }}>{p.yearly}%</span>, 'payback-yearly')}
                {row('Profit a month (last 3 months)', p.monthly == null ? '–' : whole(p.monthly))}
                {row('Set up for', <>{whole(p.cost)} · <Link href={setupHref} className="font-bold" style={{ color: 'var(--brand-primary-text)' }} data-testid="payback-change">Change</Link></>)}
              </div>
              <p className="text-[11.5px] mt-2" style={MUTED}>Counts profit since {p.since ?? 'the club joined PadelTech'}{p.before > 0 ? `, plus ${whole(p.before)} from before` : ''}.</p>
            </>)}
          </div></Section>
        )
      })() : null}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 lg:gap-x-4 items-start">
        <Section title="Revenue against budget" testId="numbers-budget">
          <div className="rounded-[18px] p-4" style={SURFACE}>
            <span className="text-[12.5px] flex items-center gap-4" style={MUTED}><span><span className="inline-block w-4 align-middle" style={{ borderTop: '2.5px solid #3b82f6' }} /> Actual</span><span><span className="inline-block w-4 align-middle" style={{ borderTop: '2px dashed var(--text-subtle)' }} /> Budget</span></span>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full mt-2" role="img" aria-label="Revenue against budget, last six months">
              {ticks.map(t => <g key={t}><line x1="46" x2={W - 14} y1={ys(t)} y2={ys(t)} stroke="var(--border)" /><text x="0" y={ys(t) + 5} fontSize="14" fontWeight="600" fill="var(--text-muted)">{short(t)}</text></g>)}
              <path d={path(n.series.map(s => s.budget))} fill="none" stroke="var(--text-subtle)" strokeWidth="2.5" strokeDasharray="6 5" />
              <path d={path(n.series.map(s => s.actual))} fill="none" stroke="#3b82f6" strokeWidth="3.5" />
              {n.series.map((s, k) => <g key={s.month}><circle cx={xs(k)} cy={ys(s.actual)} r="5.5" fill="#3b82f6" stroke="var(--bg-surface)" strokeWidth="2"><title>{`${s.label}: ${money(s.actual)}${s.budget != null ? ` (budget ${whole(s.budget)})` : ''}`}</title></circle>
                <text x={xs(k)} y={H - 5} fontSize="14" fontWeight="600" textAnchor="middle" fill="var(--text-muted)">{s.label}</text></g>)}
            </svg>
            {!n.series.some(s => s.budget != null) && <p className="text-[13px] mt-1" style={MUTED}>No budget yet. {!investor ? 'The investor can set one.' : budgetReady ? budgetLink : 'Budgets need the 081 database change.'}</p>}
          </div>
        </Section>
        <Section title="Do new players stick?" right="Still playing after…" testId="numbers-cohorts">
          <div className="rounded-[18px] p-3 overflow-x-auto" style={SURFACE}><table className="border-separate w-full text-[13px]" style={{ borderSpacing: 4 }}>
            <thead><tr>{['Started', 'Players', '1 month', '2 months', '3 months'].map(h => <th key={h} className="text-[12px] font-bold px-1 text-center first:text-left" style={MUTED}>{h}</th>)}</tr></thead>
            <tbody>{n.cohorts.map(c => <tr key={c.month}><td className="font-bold pr-2" style={TEXT}>{c.label}</td><td className="text-center font-extrabold" style={TEXT}>{c.players}</td>
              {c.kept.map((v, k) => <td key={k} className="text-center font-extrabold rounded-[8px] px-2 py-1.5" style={{ background: heatBg(v), color: v == null ? 'var(--text-subtle)' : heatFg(v) }}>{v == null ? '–' : `${v}%`}</td>)}</tr>)}</tbody>
          </table></div>
          <div className="grid grid-cols-2 gap-2 lg:gap-3 mt-2.5">
            <Stat label="Members who left" value={n.memberChurn == null ? '–' : `${n.memberChurn}%`} valueId="numbers-churn" />
            <Stat label="Cancellations" value={n.cancellations == null ? '–' : `${n.cancellations}%`} note="Of all bookings" />
          </div>
        </Section>
      </div>
    </div>
  )
}
