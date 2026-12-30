import BackLink from '@/components/ui/BackLink'
import { BigFigure, BlueCard, BlueSwitch, FigureRow, Note, PageHead, QuietLink, Rows, Section, Stat, SURFACE, blueWords } from '@/components/ui/PageParts'
import { redirect } from 'next/navigation'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadPlatformNumbers } from '@/lib/platform-numbers-server'
import { changePct, type PlatformPeriod } from '@/lib/platform-numbers'

export const metadata = { title: 'PadelTech numbers' }
export const dynamic = 'force-dynamic'

const PERIODS: { key: PlatformPeriod; label: string }[] = [{ key: 'month', label: 'This month' }, { key: 'last', label: 'Last month' }, { key: '12m', label: '12 months' }]
const figure = (c: number, d: number) => `$${(c / 100).toLocaleString('en-NZ', { minimumFractionDigits: d, maximumFractionDigits: d })}`
const money = (c: number) => figure(c, 2), whole = (c: number) => figure(c, 0)
const STATE_DOT: Record<string, string> = { live: '#1f9a5f', soon: '#3b82f6', off: '#8a94a6' }
const STATE_WORD: Record<string, string> = { live: 'Live', soon: 'Coming soon', off: 'Off' }

// PadelTech's own numbers (Dashboard): what PadelTech earned, money through the app, clubs, players and growth, for the
// person who runs PadelTech and its investors. Platform admins only.
export default async function PlatformNumbersPage({ searchParams }: { searchParams?: { p?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller) redirect('/club/login')
  if (!isPlatformAdmin(caller)) redirect('/')
  const period: PlatformPeriod = PERIODS.some(p => p.key === searchParams?.p) ? (searchParams!.p as PlatformPeriod) : 'month'
  const n = await loadPlatformNumbers(createAdminClient() as any, period, Date.now())

  const than = period === 'month' ? `the same days of ${n.compareLabel}` : n.compareLabel
  const more = (now: number, before: number | null) => { const c = changePct(now, before); return c === null || !n.compareLabel ? undefined : c === 0 ? `The same as ${n.compareLabel}` : `${Math.abs(c)}% ${c > 0 ? 'more' : 'fewer'} than ${n.compareLabel}` }
  const max = Math.max(1, ...n.series.map(s => s.earnedCents))
  const nothingYet = n.earnedCents === 0 && n.series.every(s => s.earnedCents === 0), change = changePct(n.earnedCents, n.earnedPrev)

  return (
    <div className="w-full" data-testid="platform-numbers">
      <div className="mb-3 hidden md:block"><BackLink fallback="/platform" label="Clubs and fees" /></div>
      <PageHead title="PadelTech numbers" sub={n.label} right={<QuietLink plain href={`/api/platform/numbers${period === 'month' ? '' : `?p=${period}`}`} testId="pn-download">Download</QuietLink>} />
      <BlueCard testId="pn-hero">
        <p className="text-[13.5px] font-bold" style={blueWords}>PadelTech earned {period === '12m' ? 'in the last 12 months' : period === 'month' ? 'this month so far' : `in ${n.label}`}</p>
        <BigFigure testId="pn-earned">{money(n.earnedCents)}</BigFigure>
        {(n.yearlyCents !== null || (change !== null && n.compareLabel)) && <p className="text-[13.5px] font-semibold mt-1.5" style={blueWords}>
          {change !== null && n.compareLabel ? <>{change === 0 ? 'The same as' : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)}% on`} {than}. </> : null}
          {n.yearlyCents !== null && <>On track for <b className="price-figure" style={{ color: '#fff' }} data-testid="pn-yearly">{whole(n.yearlyCents)} a year</b></>}
        </p>}
        <BlueSwitch label="Period" testId="pn-periods" items={PERIODS.map(p => ({ key: p.key, label: p.label, href: p.key === 'month' ? '/platform/numbers' : `/platform/numbers?p=${p.key}`, on: p.key === period }))} />
      </BlueCard>
      {nothingYet && <Note testId="pn-empty">No card payments yet. PadelTech earns its fee once clubs take payments through the app.</Note>}

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 lg:gap-3 mt-3">
        <Stat testId="pn-money" valueId="pn-paid" label="Money through the app" value={money(n.paidCents)} note={`${n.payments} card ${n.payments === 1 ? 'payment' : 'payments'}`} />
        <Stat testId="pn-avg" label="Average payment" value={n.avgPaymentCents === null ? '–' : money(n.avgPaymentCents)} />
        <Stat testId="pn-players" label="Active players" value={n.players.toLocaleString('en-NZ')} note={more(n.players, n.playersPrev)} />
        <Stat testId="pn-back" label="Players come back" value={n.comeBackPct === null ? '–' : `${n.comeBackPct}%`} note={period === '12m' ? 'Played in both halves of the year' : `Played again after ${n.compareLabel}`} />
        <Stat testId="pn-games" label="Games played" value={n.games.toLocaleString('en-NZ')} note={more(n.games, n.gamesPrev)} />
        <Stat testId="pn-clubs" label={n.clubs.live === 1 ? 'Club live' : 'Clubs live'} value={String(n.clubs.live)} note={`${n.clubs.soon} coming soon`} />
      </div>

      <div className="grid lg:grid-cols-2 lg:gap-x-4 items-start">
        <Section title="What PadelTech earned" right="6 months" testId="pn-chart">
          <div className="rounded-[18px] px-4 pt-4 pb-3" style={SURFACE}>
            <div className="flex items-end gap-2" style={{ height: 150 }} role="img" aria-label={n.series.map(s => `${s.label} ${money(s.earnedCents)}`).join(', ')}>
              {n.series.map((s, i) => (
                <div key={s.month} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
                  <div className="price-figure text-[12px] mb-1 whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{whole(s.earnedCents)}</div>
                  <div className="w-full rounded-[8px]" style={{ height: `${Math.max(3, (s.earnedCents / max) * 100)}px`, background: i === n.series.length - 1 ? '#d4f53c' : '#3b82f6' }} />
                  <div className="text-[12px] font-bold mt-1.5" style={{ color: 'var(--text-muted)' }}>{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </Section>
        <Section title="Clubs" right="Earned" testId="pn-clubs-table">
          <Rows>
            {n.byClub.length === 0 ? <p className="text-[14px] px-4 py-4" style={{ color: 'var(--text-muted)' }}>No clubs live or coming soon yet.</p>
              : n.byClub.map(r => <FigureRow key={r.slug} testId="pn-club-row" label={r.name} value={money(r.feeCents)}
                sub={<><span aria-hidden className="inline-block rounded-full mr-1.5" style={{ width: 8, height: 8, background: STATE_DOT[r.state] }} />{STATE_WORD[r.state]} · {money(r.paidCents)} paid · {r.players} {r.players === 1 ? 'player' : 'players'}</>} />)}
          </Rows>
        </Section>
      </div>
      <Note>Earned is PadelTech&apos;s fee on every card payment. Money is what players paid by card through the app, before refunds. Months are New Zealand time.</Note>
    </div>
  )
}
