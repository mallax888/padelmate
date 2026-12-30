'use client'
// The monthly owner report (owners only): what the club took, what PadelTech won back, what is still on the table,
// how each court did, when people play, the players, and three ideas for the month ahead. The same numbers go out
// by email on the 1st of each month.
import Link from 'next/link'
import ClubPicker from '@/components/ui/ClubPicker'
import MonthPicker from '@/components/ui/MonthPicker'
import { BarRow, BigFigure, BlueCard, PageHead, Rows, Section, Stat, SURFACE, blueWords } from '@/components/ui/PageParts'
import type { MonthlyReport as Report } from '@/lib/insights'

// Quiet to full: grey, then deeper to brighter blue.
const heatColour = (v: number | null) => (v == null ? 'transparent' : v < 25 ? 'var(--bg-raised)' : v < 50 ? '#1d3f8d' : v < 75 ? '#2c5fc4' : '#7fb0ff')
const MUTED = { color: 'var(--text-muted)' } as const
const compare = (n: number) => (n === 0 ? 'No change' : `${Math.abs(n).toLocaleString('en-NZ')} ${n > 0 ? 'more' : 'fewer'}`)

export type MonthlyReportProps = {
  clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; sign: string
  months: { key: string; label: string }[]; report: Report; ideas: { title: string; sub: string }[]; nextMonthLabel: string; hasCourts: boolean
}

export default function MonthlyReport({ clubs, venueSlug, clubName, sign, months, report: r, ideas, nextMonthLabel, hasCourts }: MonthlyReportProps) {
  const money = (n: number) => `${n < 0 ? '−' : ''}${sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const parts = ([['Fill-it offers', r.wonBack.offers], ['waitlist', r.wonBack.waitlist], ['unpaid shares chased', r.wonBack.chased]] as const).filter(([, v]) => v > 0)
  const q = encodeURIComponent(venueSlug)

  return (
    <div className="w-full" data-testid="monthly-report">
      <PageHead title="Monthly report" sub={<MonthPicker testId="report-months" itemTestId="report-month" current={r.month} months={months.map(m => ({ ...m, href: `/admin/report?venue=${q}&month=${m.key}` }))} />} />
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venueSlug} hrefPrefix={`/admin/report?month=${r.month}&venue=`} />}
      <BlueCard testId="report-hero">
        <p className="text-[13.5px] font-bold" style={blueWords}>{clubName} took</p>
        <BigFigure testId="report-takings">{money(r.takings)}</BigFigure>
        <p className="text-[14px] font-semibold mt-1.5" style={blueWords} data-testid="report-change">
          {r.prevTakings === 0 && r.takings === 0 ? `No bookings in ${r.label} or ${r.prevLabel}`
            : r.diff === 0 ? `The same as ${r.prevLabel}`
            : <>{r.diff > 0 ? 'Up' : 'Down'} <span className="price-figure" style={{ color: '#fff' }}>{money(Math.abs(r.diff))}</span> on {r.prevLabel}{r.diffPct != null ? ` (${Math.abs(r.diffPct)}%)` : ''}</>}
        </p>
      </BlueCard>
      <div className={`grid gap-2 lg:gap-3 mt-3 ${r.takings > 0 || r.players.played > 0 ? 'grid-cols-2' : ''}`}>
        <Stat testId="report-won-back" label="Won back by PadelTech" value={money(r.wonBack.total)} note={parts.length ? parts.map(([t, v]) => `${t} ${money(v)}`).join(', ') : 'Offers, the waitlist and reminders'} />
        {(r.takings > 0 || r.players.played > 0) && <Stat testId="report-on-table" label="Still on the table" value={money(r.onTable.amount)} note={`${r.onTable.emptyHours.toLocaleString('en-NZ')} empty hours in busy times`} />}
      </div>
      <div className="grid lg:grid-cols-2 lg:gap-x-4">
        <div className="min-w-0 lg:flex lg:flex-col">
          <Section title="Players" testId="report-players">
            <div className="grid grid-cols-3 gap-2 lg:gap-3">
              <Stat label="Played" value={r.players.played.toLocaleString('en-NZ')} note={compare(r.players.played - r.players.playedPrev)} />
              <Stat label="New" value={r.players.fresh.toLocaleString('en-NZ')} note={compare(r.players.fresh - r.players.freshPrev)} />
              <Stat label="Drifting away" value={r.players.drifting.toLocaleString('en-NZ')} note="No game in 30 days" />
            </div>
          </Section>
          <Section title="When people play" testId="report-heat" className="lg:flex-1 lg:flex lg:flex-col">
            <div className="rounded-[18px] p-3.5 sm:p-4 lg:flex-1 lg:flex lg:flex-col" style={SURFACE}>
              <div className="grid gap-1.5 lg:flex-1" style={{ gridTemplateRows: `auto repeat(${r.heat.bands.length}, minmax(32px, 1fr))`, gridTemplateColumns: '64px repeat(7, minmax(0, 1fr))' }}>
                <span />
                {r.heat.days.map(d => <span key={d} className="text-[12px] font-bold text-center" style={MUTED}>{d}</span>)}
                {r.heat.bands.map((b, bi) => (
                  <div key={b} className="contents">
                    <span className="text-[12.5px] font-bold self-center" style={MUTED}>{b}</span>
                    {r.heat.cells[bi].map((v, di) => (
                      <span key={di} className="rounded-[8px] min-h-8" title={v == null ? 'Closed' : `${v}% full`} style={{ background: heatColour(v), border: v == null ? '1px dashed var(--border)' : undefined }} data-testid="heat-cell" data-pct={v ?? ''} />
                    ))}
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-1.5 mt-3 text-[12px] font-bold" style={MUTED}>
                Quiet {[10, 30, 60, 90].map(v => <span key={v} className="inline-block rounded-[4px]" style={{ width: 14, height: 10, background: heatColour(v) }} />)} Full
              </div>
              {r.heatNote && <p className="text-[13px] mt-2.5" style={MUTED}>{r.heatNote}</p>}
            </div>
          </Section>
        </div>
        <div className="min-w-0 lg:flex lg:flex-col">
          {hasCourts && r.courts.length > 0 && (
            <Section title="How full each court was" testId="report-courts" className="lg:flex-1 lg:flex lg:flex-col">
              <Rows className="lg:flex-1 lg:flex lg:flex-col lg:[&>*]:flex-1">{r.courts.map(c => <BarRow key={c.id} label={c.name} pct={c.pct} testId="report-court" />)}{r.courtNote && <p className="px-4 py-3 text-[13px] lg:!flex-none" style={MUTED}>{r.courtNote}</p>}</Rows>
            </Section>
          )}
          {ideas.length > 0 && (
            <Section title={`${ideas.length} ${ideas.length === 1 ? 'idea' : 'ideas'} for ${nextMonthLabel}`} testId="report-ideas">
              <Rows>{ideas.map((x, i) => <div key={i} className="px-4 py-3"><div className="text-[14.5px] font-bold" style={{ color: 'var(--text-primary)' }}>{x.title}</div><div className="text-[13px] mt-0.5" style={MUTED}>{x.sub}</div></div>)}</Rows>
            </Section>
          )}
        </div>
      </div>
      <div className="mt-4 lg:max-w-[420px] lg:mx-auto">
        <Link href={`/admin/suggestions?venue=${q}`} className="btn-main btn-main-lime w-full" style={{ borderRadius: 16 }} data-testid="report-to-suggestions">See the ideas</Link>
        <p className="note-under text-center">Investors get this by email on the 1st of each month. Managers never see it.</p>
      </div>
    </div>
  )
}
