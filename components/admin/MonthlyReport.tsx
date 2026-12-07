'use client'
// The monthly owner report (owners only): what the club took, what PadelTech won back, what is still on the table,
// how each court did, when people play, the players, and three ideas for the month ahead. The same numbers go out
// by email on the 1st of each month.
import Link from 'next/link'
import ClubPicker from '@/components/ui/ClubPicker'
import PageTitle from '@/components/ui/PageTitle'
import type { MonthlyReport as Report } from '@/lib/insights'

const LABEL = { letterSpacing: '0.14em', color: 'var(--label-blue)' } as const
const CARD = { background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' } as const
const PICKED = { background: 'var(--today-block-bg)', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)', border: '1px solid transparent' } as const
const PILL = { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } as const
const GREEN = '#22b06c', AMBER = '#f59e0b'
// Words and numbers use the theme's own green and amber, which are darker in light mode so they stay readable.
const GREEN_TEXT = 'var(--brand-green)', AMBER_TEXT = 'var(--busy-amber)'

// Quiet to full: grey, then deeper to brighter blue.
const heatColour = (v: number | null) => (v == null ? 'transparent' : v < 25 ? 'var(--bg-raised)' : v < 50 ? '#1d3f8d' : v < 75 ? '#2c5fc4' : '#7fb0ff')

function Section({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <section className="mt-6" data-testid={testId}>
      <div className="text-[11.5px] font-extrabold uppercase mb-2.5 ml-0.5" style={LABEL}>{title}</div>
      {children}
    </section>
  )
}

function Change({ n, onBlue = false }: { n: number; onBlue?: boolean }) {
  if (n === 0) return <span style={{ color: onBlue ? '#dbe7ff' : 'var(--text-muted)' }}>no change</span>
  const up = n > 0
  return <span style={{ color: onBlue ? (up ? '#9ff0c4' : '#ffc2c2') : up ? GREEN_TEXT : 'var(--brand-crimson)' }}>{up ? '▲' : '▼'} {Math.abs(n).toLocaleString('en-NZ')}</span>
}

export type MonthlyReportProps = {
  clubs: { slug: string; name: string }[]; venueSlug: string; clubName: string; sign: string
  months: { key: string; label: string }[]; report: Report; ideas: { title: string; sub: string }[]; nextMonthLabel: string; hasCourts: boolean
}

export default function MonthlyReport({ clubs, venueSlug, clubName, sign, months, report: r, ideas, nextMonthLabel, hasCourts }: MonthlyReportProps) {
  const money = (n: number) => `${n < 0 ? '−' : ''}${sign}${Math.abs(n).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const parts = ([['Fill-it offers', r.wonBack.offers], ['waitlist', r.wonBack.waitlist], ['unpaid shares chased', r.wonBack.chased]] as const).filter(([, v]) => v > 0)
  const lowCourt = r.courtNote ? [...r.courts].sort((a, b) => a.takings - b.takings)[0]?.id : null
  const q = encodeURIComponent(venueSlug)

  return (
    <div className="w-full" data-testid="monthly-report">
      <PageTitle sub={`What ${clubName} took, and what is still on the table`}>Monthly report</PageTitle>
      {clubs.length > 1 && <ClubPicker choices={clubs} current={venueSlug} hrefPrefix={`/admin/report?month=${r.month}&venue=`} />}
      <div className="flex flex-wrap gap-2 mb-4" data-testid="report-months">
        {months.map(m => (
          <Link key={m.key} href={`/admin/report?venue=${q}&month=${m.key}`} aria-current={m.key === r.month ? 'true' : undefined}
            className="rounded-full px-4 py-2 text-[13px] font-extrabold" style={m.key === r.month ? PICKED : PILL} data-testid={`report-month-${m.key}`}>{m.label}</Link>
        ))}
      </div>

      <div className="rounded-[24px] p-6 sm:p-8 text-white" style={{ background: 'linear-gradient(160deg,#2c5fc4,#1d3f8d)' }} data-testid="report-hero">
        <span className="inline-block rounded-full px-4 py-1.5 text-[12px] font-black uppercase" style={{ background: '#fff', color: '#0f151c', letterSpacing: '0.1em' }}>{r.label} report</span>
        <div className="text-[16px] mt-4" style={{ color: '#dbe7ff' }}>{clubName} took</div>
        <div className="text-[44px] sm:text-[56px] font-black leading-none mt-1" style={{ letterSpacing: '-0.02em' }} data-testid="report-takings">{money(r.takings)}</div>
        <div className="text-[15px] font-extrabold mt-2" data-testid="report-change">
          {r.prevTakings === 0 && r.takings === 0 ? <span style={{ color: '#dbe7ff' }}>No bookings in {r.label} or {r.prevLabel}</span>
            : r.diff === 0 ? <span style={{ color: '#dbe7ff' }}>The same as {r.prevLabel}</span>
            : <span style={{ color: r.diff > 0 ? '#9ff0c4' : '#ffc2c2' }}>{r.diff > 0 ? '▲' : '▼'} {money(Math.abs(r.diff))}{r.diffPct != null ? ` (${Math.abs(r.diffPct)}%)` : ''} on {r.prevLabel}</span>}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
        <div className="rounded-[20px] p-5" style={{ ...CARD, borderColor: 'rgba(34,176,108,.45)' }} data-testid="report-won-back">
          <div className="text-[14px] font-bold" style={{ color: 'var(--text-muted)' }}>Won back by PadelTech</div>
          <div className="text-[32px] font-black mt-1" style={{ color: GREEN_TEXT }}>{money(r.wonBack.total)}</div>
          <div className="text-[13px] font-bold mt-1" style={{ color: 'var(--text-muted)' }}>{parts.length ? parts.map(([t, v]) => `${t} ${money(v)}`).join(' · ') : 'Fill-it offers, the waitlist and share reminders add up here'}</div>
        </div>
        {(r.takings > 0 || r.players.played > 0) && <div className="rounded-[20px] p-5" style={{ ...CARD, borderColor: 'rgba(245,158,11,.45)' }} data-testid="report-on-table">
          <div className="text-[14px] font-bold" style={{ color: 'var(--text-muted)' }}>Still on the table</div>
          <div className="text-[32px] font-black mt-1" style={{ color: AMBER_TEXT }}>{money(r.onTable.amount)}</div>
          <div className="text-[13px] font-bold mt-1" style={{ color: 'var(--text-muted)' }}>{r.onTable.emptyHours.toLocaleString('en-NZ')} empty court-hours in busy times</div>
        </div>}
      </div>

      {hasCourts && r.courts.length > 0 && (
        <Section title="Courts" testId="report-courts">
          <div className="rounded-[20px] p-5" style={CARD}>
            <div className="flex flex-col gap-3">
              {r.courts.map(c => (
                <div key={c.id} className="grid grid-cols-[90px_1fr_48px] sm:grid-cols-[110px_1fr_56px] items-center gap-3" data-testid="report-court">
                  <span className="text-[14px] font-extrabold truncate" style={{ color: 'var(--text-primary)' }}>{c.name}</span>
                  <span className="h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-raised)' }}>
                    <span className="block h-full rounded-full" style={{ width: `${Math.min(100, c.pct)}%`, background: c.id === lowCourt ? AMBER : GREEN }} />
                  </span>
                  <span className="text-[14px] font-black text-right" style={{ color: c.id === lowCourt ? AMBER_TEXT : 'var(--text-primary)' }}>{c.pct}%</span>
                </div>
              ))}
            </div>
            <p className="text-[13px] mt-4" style={{ color: 'var(--text-muted)' }}>{r.courtNote ?? 'Share of each court’s opening hours that was booked.'}</p>
          </div>
        </Section>
      )}

      <Section title="When people play" testId="report-heat">
        <div className="rounded-[20px] p-5 overflow-x-auto" style={CARD}>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: '72px repeat(7, minmax(34px, 1fr))', maxWidth: 520 }}>
            <span />
            {r.heat.days.map(d => <span key={d} className="text-[12px] font-extrabold text-center" style={{ color: 'var(--text-muted)' }}>{d}</span>)}
            {r.heat.bands.map((b, bi) => (
              <div key={b} className="contents">
                <span className="text-[12.5px] font-bold self-center" style={{ color: 'var(--text-muted)' }}>{b}</span>
                {r.heat.cells[bi].map((v, di) => (
                  <span key={di} className="rounded-[8px] h-8" title={v == null ? 'Closed' : `${v}% full`} style={{ background: heatColour(v), border: v == null ? '1px dashed var(--border)' : undefined }} data-testid="heat-cell" data-pct={v ?? ''} />
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5 mt-3 text-[11.5px] font-bold" style={{ color: 'var(--text-subtle)' }}>
            Quiet {[10, 30, 60, 90].map(v => <span key={v} className="inline-block rounded-[4px]" style={{ width: 14, height: 10, background: heatColour(v) }} />)} Full
          </div>
          {r.heatNote && <p className="text-[13px] mt-3" style={{ color: 'var(--text-muted)' }}>{r.heatNote}</p>}
        </div>
      </Section>

      <Section title="Players" testId="report-players">
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          {([['Played', r.players.played, r.players.played - r.players.playedPrev], ['New', r.players.fresh, r.players.fresh - r.players.freshPrev]] as const).map(([t, v, d]) => (
            <div key={t} className="rounded-[20px] p-4 sm:p-5" style={CARD}>
              <div className="text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>{t}</div>
              <div className="text-[28px] sm:text-[34px] font-black" style={{ color: 'var(--text-primary)' }}>{v.toLocaleString('en-NZ')}</div>
              <div className="text-[13px] font-extrabold"><Change n={d} /></div>
            </div>
          ))}
          <div className="rounded-[20px] p-4 sm:p-5" style={CARD}>
            <div className="text-[13.5px] font-bold" style={{ color: 'var(--text-muted)' }}>Drifting away</div>
            <div className="text-[28px] sm:text-[34px] font-black" style={{ color: AMBER_TEXT }}>{r.players.drifting.toLocaleString('en-NZ')}</div>
            <div className="text-[13px] font-extrabold" style={{ color: 'var(--text-muted)' }}>no game in 30 days</div>
          </div>
        </div>
      </Section>

      {ideas.length > 0 && (
        <Section title={`${ideas.length} ${ideas.length === 1 ? 'idea' : 'ideas'} for ${nextMonthLabel}`} testId="report-ideas">
          <div className="rounded-[20px] overflow-hidden" style={CARD}>
            {ideas.map((x, i) => (
              <div key={i} className="px-5 py-4" style={i ? { borderTop: '1px solid var(--border)' } : undefined}>
                <div className="text-[15px] font-black" style={{ color: 'var(--text-primary)' }}>{x.title}</div>
                <div className="text-[13.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{x.sub}</div>
              </div>
            ))}
          </div>
        </Section>
      )}
      <Link href={`/admin/suggestions?venue=${q}`} className="btn-main btn-main-lime mt-5 w-full" style={{ borderRadius: 16 }} data-testid="report-to-suggestions">See the suggestions →</Link>
      <p className="text-[12.5px] text-center mt-3" style={{ color: 'var(--text-subtle)' }}>Owners get this by email on the 1st of each month. Managers never sees it.</p>
    </div>
  )
}
