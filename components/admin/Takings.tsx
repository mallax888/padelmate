'use client'
// What the club took: the total and day by day, by court, how people paid, the top players, and one Download button for
// Excel, a one-page PDF or a plain list.
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { format, parseISO } from 'date-fns'
import ReportSheet from '@/components/admin/ReportSheet'
import Sheet from '@/components/ui/Sheet'
import Toggle from '@/components/ui/Toggle'
import { BLUE, Box, CARD, Facts, FULL, Head, More, OpenRow, PeriodChoices, Tile } from '@/components/admin/ReportParts'
import { WalletIcon } from '@/components/ui/Icons'
import { currencyForVenueSlug, formatPrice } from '@/lib/currency'
import { change, detailedCsv, paidGroups, previousRange, summarise, weekdayName, type Change, type DateRange, type FinancialCreditTx, type PeriodKey, type ReportRow } from '@/lib/report-rules'
import { drawRevenueChart } from '@/lib/report-chart'
import { buildWorkbook } from '@/lib/report-xlsx'
import { NO_COSTS, breakevenView, type RunningCosts } from '@/lib/running-costs'
import { save } from '@/lib/save'

const short = (s: string) => format(parseISO(s), 'd MMM'), muted = { color: 'var(--text-muted)' } as const, main = { color: 'var(--text-primary)' } as const
const PAID: Record<string, string> = { card: FULL, wallet: 'var(--lime-text)', member: '#a78bfa', desk: '#8d99aa', other: 'var(--text-subtle)' }
const initials = (n: string) => n.split(' ').filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase()
type Gift = { soldCents: number; soldCount: number; usedCents: number; usedBookings: number; owedCents: number }

function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8;' })), a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url)
}

export type TakingsProps = {
  rows: ReportRow[]; creditTransactions: FinancialCreditTx[]; venueSlug: string; clubName: string; today: string; range: DateRange; before: DateRange
  /** Each club's running costs, for the break-even line. */ runningCosts: Record<string, RunningCosts> | null
  period: PeriodKey; onPeriod: (k: PeriodKey) => void; downloading: boolean; onDownloaded: () => void
}

export default function Takings({ rows, creditTransactions, venueSlug, clubName, today, range, before, runningCosts, period, onPeriod, downloading, onDownloaded }: TakingsProps) {
  const router = useRouter(), currency = currencyForVenueSlug(venueSlug)
  const [mounted, setMounted] = useState(false), [open, setOpen] = useState<string | null>(null), [kind, setKind] = useState<'xlsx' | 'pdf' | 'csv'>('xlsx'), [busy, setBusy] = useState(false)
  useEffect(() => setMounted(true), []) // the printable page goes straight into <body>, once there is one
  const s = summarise(rows, range), was = summarise(rows, before), whole = (n: number) => formatPrice(Math.round(n), currency).replace(/\.00$/, ''), exact = (n: number) => formatPrice(n, currency)
  // A tiny start makes a silly percentage (▲ 2,900%), so past double it the earlier figure is shown instead.
  const words = (c: Change, from: string, same = 'No change') => c.dir === 'none' ? same : c.dir === 'new' ? 'None before' : c.dir === 'flat' ? same : c.dir === 'up' && (c.pct as number) > 200 ? `▲ from ${from}` : `${c.dir === 'up' ? '▲' : '▼'} ${Math.abs(c.pct as number)}%`
  const best = s.byDay.reduce((m, x) => (x.revenue > m.revenue ? x : m), s.byDay[0] ?? { date: '', revenue: 0, bookings: 0 }), took = change(s.revenue, was.revenue)
  const paid = paidGroups(s.byMethod), maxCourt = Math.max(1, ...s.byCourt.map(c => c.revenue))

  // Running costs, set in Club settings: the break-even line on the chart and what was left over.
  const costs = runningCosts?.[venueSlug] ?? NO_COSTS, hasCosts = costs.monthly > 0, [lineAt, setLineAt] = useState<Record<string, boolean>>({}), lineOn = hasCosts && (lineAt[venueSlug] ?? costs.show)
  const be = hasCosts ? breakevenView(s.byDay, costs.monthly, today) : null, line = lineOn ? be : null, max = Math.max(1, best.revenue, line?.daily ?? 0)
  const flip = async () => {
    const next = !lineOn; setLineAt(l => ({ ...l, [venueSlug]: next }))
    const error = await save('/api/admin/running-costs', { venueSlug, show: next })
    if (error) { setLineAt(l => ({ ...l, [venueSlug]: !next })); toast.error(error) } else router.refresh()
  }

  const [gift, setGift] = useState<Gift | null>(null)
  useEffect(() => {
    let off = false; setGift(null)
    fetch(`/api/admin/gift-cards?venueSlug=${encodeURIComponent(venueSlug)}&from=${range.from}&to=${range.to}`).then(r => (r.ok ? r.json() : null)).then(d => { if (!off && d?.available) setGift(d) }).catch(() => {})
    return () => { off = true }
  }, [venueSlug, range.from, range.to])
  const credit = (type: string) => creditTransactions.filter(t => { const d = t.created_at.slice(0, 10); return d >= range.from && d <= range.to && t.type === type }).reduce((n, t) => n + Math.abs(t.amount), 0)

  const file = (what: string, end: string) => `padeltech-${what}-${clubName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${range.from}-to-${range.to}.${end}`
  const download = async () => {
    if (kind === 'pdf') { flushSync(onDownloaded); window.print(); return } // the pop-up has to be gone first, or it prints too
    if (kind === 'csv') { saveFile(file('bookings', 'csv'), detailedCsv(rows, range, { clubName, venueSlug, currency })); onDownloaded(); return }
    setBusy(true)
    try {
      const { default: writeExcelFile } = await import('write-excel-file/browser'), mid = s.byDay[Math.floor(s.byDay.length / 2)] // loaded only when asked for
      const chart = await drawRevenueChart(s.byDay, best.date, { from: short(range.from), mid: mid ? short(mid.date) : '', to: short(range.to) }).catch(() => null)
      await writeExcelFile(buildWorkbook({ clubName, venueSlug, currency, range, prevRange: previousRange(range), rows, summary: s, prev: was, preparedOn: today, chart }) as any, { fontFamily: 'Calibri' } as any).toFile(file('report', 'xlsx'))
      onDownloaded()
    } catch { toast.error('That file could not be made. Please try again.') } finally { setBusy(false) }
  }

  const player = (m: typeof s.topMembers[number]) => (
    <div key={m.name + m.plan} className="flex items-center gap-3 px-3.5 py-2.5" data-testid="report-member">
      <span aria-hidden className="shrink-0 grid place-items-center rounded-full text-white text-[12.5px] font-extrabold" style={{ width: 36, height: 36, background: BLUE }}>{initials(m.name)}</span>
      <span className="flex-1 min-w-0"><span className="block text-[15px] font-bold truncate" style={main}>{m.name}</span><span className="block text-[12.5px]" style={muted}>{m.bookings} {m.bookings === 1 ? 'booking' : 'bookings'}{m.plan && ` · ${m.plan}`}</span></span>
      <b className="text-[15.5px] shrink-0" style={main}>{whole(m.spent)}</b>
    </div>
  )
  const Empty = ({ children }: { children: ReactNode }) => <p className="text-[14px] px-4 py-5" style={muted}>{children}</p>
  return (
    <div className="grid gap-x-6 lg:grid-cols-[1.15fr_1fr]">
      <section className="flex flex-col">
        <div className="rounded-[20px] px-4 pt-3.5 pb-3 text-white" style={{ background: 'linear-gradient(140deg,#2f6fd6,#1c418f)' }} data-testid="report-kpi-revenue">
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.12em', color: '#dbe7ff' }}>Taken</div>
          <div className="text-[36px] font-black leading-tight" style={{ letterSpacing: '-0.03em' }} data-testid="taken-total">{whole(s.revenue)}</div>
          <div className="text-[13px] font-bold" style={{ color: '#dbe7ff' }} data-testid="report-delta">{s.revenue === 0 && was.revenue === 0 ? 'Nothing taken in these dates or the ones before' : `${words(took, whole(was.revenue))}${took.dir === 'up' || took.dir === 'down' ? ` on the ${range.days} days before` : ''}`}</div>
          {s.revenue > 0 && <>
            <div className="relative flex items-end mt-3" style={{ height: 84, gap: range.days > 60 ? 1 : 2 }} role="img" data-testid="report-chart" data-breakeven={line ? 'on' : 'off'}
              aria-label={`Taken each day. The best day was ${weekdayName(best.date)} ${short(best.date)} with ${exact(best.revenue)}.${line ? ` The dashed line is what a day costs to run, ${exact(line.daily)}.` : ''}`}>
              {s.byDay.map((x, i) => <span key={x.date} className="flex-1 rounded-t-[3px]" data-day={x.date} data-state={line?.marks[i]?.state} title={`${weekdayName(x.date).slice(0, 3)} ${short(x.date)}: ${exact(x.revenue)} · ${x.bookings} ${x.bookings === 1 ? 'booking' : 'bookings'}`} style={{ height: `${x.revenue > 0 ? Math.max(3, (x.revenue / max) * 100) : 1.5}%`, background: '#fff', opacity: line?.marks[i]?.state === 'below' ? 0.38 : 0.82 }} />)}
              {line && <span aria-hidden data-testid="report-breakeven-line" className="absolute inset-x-0" style={{ bottom: `${(line.daily / max) * 100}%`, borderTop: '2px dashed #d4f53c' }} />}
            </div>
            <div className="flex justify-between gap-2 text-[11.5px] font-bold mt-1.5" style={{ color: '#dbe7ff' }}><span className="shrink-0">{short(range.from)}</span><span className="text-center" data-testid="report-best-day">Best day: {weekdayName(best.date).slice(0, 3)} {short(best.date)}, {whole(best.revenue)}</span><span className="shrink-0">{short(range.to)}</span></div>
            {line && <p className="text-[12px] font-bold mt-1.5" style={{ color: '#dbe7ff' }} data-testid="report-breakeven-legend"><i aria-hidden style={{ display: 'inline-block', width: 18, borderTop: '2px dashed #d4f53c', verticalAlign: 'middle', marginRight: 6 }} />{whole(line.daily)} a day covers your costs</p>}
          </>}
        </div>
        <div className="grid grid-cols-3 gap-2 mt-2.5">
          <Tile testId="report-kpi-bookings" label="Bookings" value={s.bookings.toLocaleString('en-NZ')} note={words(change(s.bookings, was.bookings), String(was.bookings))} />
          <Tile testId="report-kpi-average" label="Average" value={whole(s.average)} note={words(change(s.average, was.average), whole(was.average))} />
          <Tile testId="report-kpi-cancelled" label="Cancelled" value={whole(s.cancelled)} note={words(change(s.cancelled, was.cancelled), whole(was.cancelled))} />
        </div>
        {s.cancelled > 0 && <p className="text-[12px] mt-2 px-1 leading-snug" style={muted} data-testid="cancelled-note">Cancelled is an estimate: card bookings cancelled in these dates, at full price, whatever was given back.</p>}
        <Head>How people paid</Head>
        <div className="rounded-[18px] px-4 py-3.5 lg:flex-1" style={CARD} data-testid="report-by-method">
          {paid.length === 0 ? <p className="text-[14px] py-1" style={muted}>Nothing in these dates yet.</p> : <>
            <div className="flex mb-2" style={{ height: 14, gap: 2 }} aria-hidden>{paid.filter(g => g.revenue > 0).map(g => <span key={g.key} className="rounded-[4px]" style={{ flex: `${g.revenue} 0 4px`, background: PAID[g.key] }} />)}</div>
            {paid.map(g => <div key={g.key} className="flex items-center justify-between gap-3 py-1 text-[14px]" data-testid="report-by-method-row"><span className="inline-flex items-center gap-2" style={main}><i aria-hidden className="rounded-full" style={{ width: 9, height: 9, background: PAID[g.key] }} />{g.label}</span><b style={main}>{g.revenue === 0 ? `${g.bookings} ${g.bookings === 1 ? 'booking' : 'bookings'}` : whole(g.revenue)}</b></div>)}
          </>}
        </div>
      </section>

      <section className="lg:-mt-5 flex flex-col">
        <Head>By court</Head>
        <Box testId="report-by-court" grow>
          {s.byCourt.length === 0 ? <Empty>Nothing in these dates yet.</Empty> : s.byCourt.map(c => {
            const n = c.name.match(/\d+/)?.[0]
            return (
              <div key={c.name} className="flex items-center gap-3 px-3.5 py-2.5" data-testid="report-by-court-row">
                <span aria-hidden className="shrink-0 grid place-items-center rounded-[11px] text-white text-[16px] font-black" style={{ width: 36, height: 36, background: BLUE }}>{n ?? c.name.slice(0, 1).toUpperCase()}</span>
                <span className="flex-1 min-w-0"><span className={/^court \d+$/i.test(c.name) ? 'sr-only' : 'block text-[13.5px] font-bold truncate mb-1'} style={main}>{c.name}</span>
                  <span className="block rounded-full overflow-hidden" style={{ height: 9, background: 'color-mix(in srgb, var(--text-subtle) 22%, transparent)' }}><span className="block h-full rounded-full" style={{ width: `${Math.max(2, (c.revenue / maxCourt) * 100)}%`, background: FULL }} /></span></span>
                <span className="text-right shrink-0" style={{ minWidth: 84 }}><b className="block text-[15.5px]" style={main}>{whole(c.revenue)}</b><span className="block text-[12px]" style={muted}>{c.bookings} {c.bookings === 1 ? 'booking' : 'bookings'}</span></span>
              </div>
            )
          })}
        </Box>
        <Head right={s.topMembers.length > 3 && <More onClick={() => setOpen('players')} testId="see-all-players">See all {s.topMembers.length}</More>}>Top players</Head>
        <Box testId="report-top-members" grow>{s.topMembers.length === 0 ? <Empty>Nobody in these dates yet.</Empty> : s.topMembers.slice(0, 3).map(player)}</Box>
        <div className="mt-3">
          <Box>
            <OpenRow testId="row-gift" icon={<WalletIcon size={17} />} title="Wallet and gift cards" value={gift ? `${whole(gift.soldCents / 100)} sold` : ''} onClick={() => setOpen('gift')} />
            {be && <OpenRow testId="row-left" icon="trend" title="Left after costs" value={be.countedDays === 0 ? 'Tomorrow' : `${be.left < 0 ? '−' : ''}${whole(Math.abs(be.left))}`} onClick={() => setOpen('left')} />}
          </Box>
        </div>
      </section>

      {open === 'players' && <Sheet label="Top players" title="Who spends the most" cancelText="Close" onClose={() => setOpen(null)} testId="players-sheet"><div className="mt-4"><Box>{s.topMembers.map(player)}</Box></div></Sheet>}
      {open === 'gift' && (
        <Sheet label="Wallet and gift cards" title="Paid before they play" cancelText="Close" onClose={() => setOpen(null)} testId="gift-sheet">
          {gift ? <div data-testid="report-gift-cards">
            <Facts items={[{ label: `Sold, ${gift.soldCount} ${gift.soldCount === 1 ? 'card' : 'cards'}`, value: exact(gift.soldCents / 100), id: 'gift-sold' }, { label: `Used on ${gift.usedBookings} ${gift.usedBookings === 1 ? 'booking' : 'bookings'}`, value: exact(gift.usedCents / 100), id: 'gift-used' }]} />
            <div className="mt-2"><Facts items={[{ label: 'Still owed as court time', value: exact(gift.owedCents / 100), id: 'gift-owed', owed: gift.owedCents > 0 }]} /></div>
            <p className="text-[12.5px] mt-2 px-0.5" style={muted}>Paid to you already; players will book with it.</p>
          </div> : <p className="text-[14px] mt-4" style={muted}>No gift card figures to show.</p>}
          <Head>Session credits</Head>
          <div data-testid="report-credits"><Facts items={[{ label: 'Bought', value: String(credit('purchase')) }, { label: 'Used', value: String(credit('used')) }, { label: 'Given back', value: String(credit('refund')) }]} /></div>
        </Sheet>
      )}
      {open === 'left' && be && (
        <Sheet label="Running costs" title={be.countedDays === 0 ? 'Not a full day yet' : be.left >= 0 ? 'You covered your costs' : 'Costs were higher'} sub={be.countedDays === 0 ? 'This shows once a full day of these dates has finished.' : `${be.madeDays} of ${be.countedDays} ${be.countedDays === 1 ? 'day' : 'days'} made money${be.todayInRange ? ', not counting today' : ''}.`} cancelText="Close" onClose={() => setOpen(null)} testId="left-sheet">
          <Facts items={[{ label: 'Taken', value: whole(be.taken), id: 'report-be-taken' }, { label: 'Costs', value: whole(be.costs), id: 'report-be-costs' }, { label: 'Left', value: `${be.left < 0 ? '−' : ''}${whole(Math.abs(be.left))}`, id: 'report-be-left' }]} />
          <div className="flex items-center justify-between gap-3 mt-4 px-0.5"><span><span className="block text-[15px] font-extrabold" style={main}>Line on the chart</span><span className="block text-[12.5px]" style={muted}>What a day costs to run, {whole(be.daily)}</span></span><Toggle on={lineOn} label="Line on the chart" onClick={() => void flip()} /></div>
          <Link href={`/admin/setup?venue=${encodeURIComponent(venueSlug)}#running-costs`} className="inline-flex items-center text-[14px] font-extrabold mt-1" style={{ minHeight: 44, color: 'var(--label-blue)' }} data-testid="report-costs-edit">Change your running costs ›</Link>
        </Sheet>
      )}
      {downloading && (
        <Sheet label="Download" title="What do you need?" onClose={onDownloaded} testId="download-sheet" busy={busy} action={busy ? 'Preparing…' : kind === 'xlsx' ? 'Download Excel' : kind === 'pdf' ? 'Make the PDF' : 'Download the list'} onAction={() => void download()} why={kind === 'csv' && s.bookings === 0 ? 'No bookings in these dates' : undefined}>
          <PeriodChoices value={period} onPick={onPeriod} />
          <div className="mt-3" role="radiogroup" aria-label="Kind of file"><Box>
            {([['xlsx', 'Excel', 'Every booking, for your accountant'], ['pdf', 'PDF', 'One clean page to print or save'], ['csv', 'Plain list (CSV)', 'For Xero and other tools']] as const).map(([k, t, d]) => (
              <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} data-testid={`file-${k}`} className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left" style={{ minHeight: 60 }}>
                <span className="flex-1"><span className="block text-[15px] font-extrabold" style={main}>{t}</span><span className="block text-[12.5px]" style={muted}>{d}</span></span>
                <span aria-hidden className="shrink-0 rounded-full" style={{ width: 24, height: 24, border: kind === k ? '7px solid var(--lime-text)' : '2px solid var(--text-subtle)' }} />
              </button>
            ))}
          </Box></div>
        </Sheet>
      )}
      {mounted && createPortal(<ReportSheet clubName={clubName} range={range} prevRange={before} summary={s} prev={was} currency={currency} preparedOn={today} />, document.body)}
    </div>
  )
}
