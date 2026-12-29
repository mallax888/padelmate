'use client'
// Busy times and Takings: one frame with the dates, the club and the switch between them, so the dates picked on one
// stay picked on the other.
import { useState, type ReactNode } from 'react'
import PageTitle from '@/components/ui/PageTitle'
import Sheet from '@/components/ui/Sheet'
import Glyph from '@/components/ui/Glyph'
import BusyTimes, { type BusyProps } from '@/components/admin/BusyTimes'
import { PeriodChoices } from '@/components/admin/ReportParts'
import Takings, { type TakingsProps } from '@/components/admin/Takings'
import { periodRange, previousRange, rangeWords, type PeriodKey } from '@/lib/report-rules'

const LABEL: Record<PeriodKey, string> = { '7': 'Last 7 days', '30': 'Last 30 days', '60': 'Last 60 days', '90': 'Last 90 days', thisMonth: 'This month', lastMonth: 'Last month' }

export default function ClubReports({ page, onPage, picker, clubName, today, busy, takings }: {
  page: 'busy' | 'takings'; onPage: (p: 'busy' | 'takings') => void
  /** The club picker, for people with several clubs. */ picker: ReactNode | null; clubName: string; today: string
  busy: Omit<BusyProps, 'range' | 'before' | 'today'>; takings: Omit<TakingsProps, 'range' | 'before' | 'today' | 'clubName' | 'period' | 'onPeriod' | 'downloading' | 'onDownloaded'>
}) {
  const [period, setPeriod] = useState<PeriodKey>('30'), [dates, setDates] = useState(false), [downloading, setDownloading] = useState(false)
  const range = periodRange(period, today), before = previousRange(range), words = rangeWords(range, today)
  return (
    <div data-testid={page === 'busy' ? 'analytics-tab' : 'takings-tab'}>
      <div className="flex items-start justify-between gap-3 mb-3.5">
        <PageTitle className="min-w-0" sub={<><span data-testid="report-range">{picker ? '' : `${clubName}, `}{words}</span>{' '}
          <button type="button" onClick={() => setDates(true)} data-testid="change-dates" className="lg:hidden font-extrabold whitespace-nowrap ml-1 px-1 -my-3" style={{ minHeight: 44, color: 'var(--label-blue)' }}>Change ›</button></>}>{page === 'busy' ? 'Busy times' : 'Takings'}</PageTitle>
        <div className="flex items-center gap-2.5 shrink-0">
          <button type="button" onClick={() => setDates(true)} data-testid="change-dates-wide" className="hidden lg:inline-flex items-center gap-2 rounded-[14px] px-4 text-[14px] font-extrabold whitespace-nowrap" style={{ minHeight: 44, background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{LABEL[period]} <span aria-hidden style={{ color: 'var(--text-muted)' }}>▾</span></button>
          {page === 'takings' && <button type="button" onClick={() => setDownloading(true)} data-testid="takings-download" className="btn-main btn-main-lime whitespace-nowrap" style={{ width: 'auto', minHeight: 44, padding: '0 15px', borderRadius: 14, fontSize: 14 }}><Glyph name="download" /> Download</button>}
        </div>
      </div>
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 mb-3.5">
        {picker}
        <div className="flex gap-1 rounded-[15px] p-1 lg:w-[290px]" style={{ background: 'var(--bg-raised)' }} role="tablist" aria-label="Which page">
          {([['busy', 'Busy times'], ['takings', 'Takings']] as const).map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={page === k} data-on={page === k ? 'true' : undefined} data-testid={`go-${k}`} onClick={() => onPage(k)} className="wh-seg flex-1 rounded-[11px] text-[14px] font-extrabold" style={{ minHeight: 44, color: page === k ? undefined : 'var(--text-muted)' }}>{t}</button>)}
        </div>
      </div>
      {page === 'busy' ? <BusyTimes {...busy} range={range} before={before} today={today} />
        : <Takings {...takings} clubName={clubName} range={range} before={before} today={today} period={period} onPeriod={setPeriod} downloading={downloading} onDownloaded={() => setDownloading(false)} />}
      {dates && <Sheet label="Dates" title="Which dates?" sub="Each is compared with the same number of days just before it." cancelText="Close" onClose={() => setDates(false)} testId="dates-sheet"><PeriodChoices value={period} onPick={k => { setPeriod(k); setDates(false) }} /></Sheet>}
    </div>
  )
}
