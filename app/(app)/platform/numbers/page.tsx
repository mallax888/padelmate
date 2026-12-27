import Link from 'next/link'
import { redirect } from 'next/navigation'
import { loadTeamCaller } from '@/lib/team-server'
import { isPlatformAdmin } from '@/lib/club-access'
import { createAdminClient } from '@/lib/supabase-admin'
import { loadPlatformNumbers } from '@/lib/platform-numbers-server'
import { changePct, type PlatformPeriod } from '@/lib/platform-numbers'

export const metadata = { title: 'PadelTech numbers' }
export const dynamic = 'force-dynamic'

const PERIODS: { key: PlatformPeriod; label: string }[] = [{ key: 'month', label: 'This month' }, { key: 'last', label: 'Last month' }, { key: '12m', label: '12 months' }]
const money = (c: number, cents = false) => `$${(c / 100).toLocaleString('en-NZ', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`
const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)' } as const
const STATE_DOT: Record<string, string> = { live: '#22b06c', soon: '#c4e62a', off: '#8a94a6' }
const STATE_WORD: Record<string, string> = { live: 'Live', soon: 'Coming soon', off: 'Off' }

// PadelTech's own numbers (Dashboard): what PadelTech earned, money through the app, clubs, players and growth, for the
// person who runs PadelTech and its investors. Platform admins only.
export default async function PlatformNumbersPage({ searchParams }: { searchParams?: { p?: string } }) {
  const caller = await loadTeamCaller()
  if (!caller) redirect('/club/login')
  if (!isPlatformAdmin(caller)) redirect('/')
  const period: PlatformPeriod = PERIODS.some(p => p.key === searchParams?.p) ? (searchParams!.p as PlatformPeriod) : 'month'
  const n = await loadPlatformNumbers(createAdminClient() as any, period, Date.now())

  const up = (now: number, before: number | null) => {
    const c = changePct(now, before)
    if (c === null || !n.compareLabel) return null
    return <span style={{ color: c >= 0 ? 'var(--brand-green)' : 'var(--brand-crimson)' }}>{c >= 0 ? 'up' : 'down'} {Math.abs(c)}% on {period === 'month' ? `the same days of ${n.compareLabel}` : n.compareLabel}</span>
  }
  const tile = (value: string, label: string, note: React.ReactNode, id: string) => (
    <div className="rounded-2xl p-3.5 min-w-0" style={card} data-testid={id}>
      <div className="text-[24px] font-black leading-tight" style={{ color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>{value}</div>
      <div className="text-[12px] font-bold mt-0.5" style={{ color: 'var(--text-muted)' }}>{label}</div>
      {note && <div className="text-[11.5px] font-extrabold mt-1.5">{note}</div>}
    </div>
  )
  const max = Math.max(1, ...n.series.map(s => s.earnedCents))
  const nothingYet = n.earnedCents === 0 && n.series.every(s => s.earnedCents === 0)

  return (
    <div className="w-full" data-testid="platform-numbers">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/platform" className="text-[11.5px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--text-subtle)' }}>Platform admin ›</Link>
          <h1 className="text-2xl font-black mt-0.5" style={{ color: 'var(--text-primary)' }}>PadelTech numbers</h1>
        </div>
        <div className="flex flex-wrap gap-2" data-testid="pn-periods">
          {PERIODS.map(p => (
            <Link key={p.key} href={p.key === 'month' ? '/platform/numbers' : `/platform/numbers?p=${p.key}`} data-active={p.key === period ? 'yes' : 'no'}
              className="rounded-full px-3.5 text-[12.5px] font-extrabold inline-flex items-center" style={p.key === period ? { minHeight: 36, background: 'var(--text-primary)', color: 'var(--bg-base)' } : { minHeight: 36, border: '1px solid var(--border)', color: 'var(--text-primary)' }}>{p.label}</Link>
          ))}
          <a href={`/api/platform/numbers${period === 'month' ? '' : `?p=${period}`}`} data-testid="pn-download" className="rounded-full px-3.5 text-[12.5px] font-extrabold inline-flex items-center" style={{ minHeight: 36, background: '#d4f53c', color: '#17240a' }}>Download for investors</a>
        </div>
      </div>

      <section className="mt-4 rounded-[22px] p-5 lg:p-6 flex flex-wrap items-end justify-between gap-4" data-testid="pn-hero"
        style={{ background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)', color: '#fff', boxShadow: 'var(--shadow-float)' }}>
        <div className="min-w-0">
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: '#d6e4ff' }}>PadelTech earned {period === '12m' ? 'in the last 12 months' : period === 'month' ? 'this month so far' : `in ${n.label}`}</div>
          <div className="text-[44px] lg:text-[52px] font-black leading-none mt-1.5" style={{ letterSpacing: '-0.03em' }} data-testid="pn-earned">{money(n.earnedCents, n.earnedCents < 100000)}</div>
          <div className="text-[13.5px] font-bold mt-2" style={{ color: '#d6e4ff' }}>
            {(() => { const c = changePct(n.earnedCents, n.earnedPrev); return c === null || !n.compareLabel ? null : <>{c >= 0 ? 'Up' : 'Down'} {Math.abs(c)}% on {period === 'month' ? `the same days of ${n.compareLabel}` : n.compareLabel}{n.yearlyCents !== null ? ' · ' : ''}</> })()}
            {n.yearlyCents !== null && <>on track for <b style={{ color: '#d4f53c' }} data-testid="pn-yearly">{money(n.yearlyCents)} a year</b></>}
          </div>
        </div>
        <div className="sm:text-right">
          <div className="text-[12.5px] font-bold" style={{ color: '#d6e4ff' }}>Money through the app</div>
          <div className="text-[26px] font-black" data-testid="pn-paid">{money(n.paidCents)}</div>
          <div className="text-[12px] font-bold" style={{ color: '#d6e4ff' }}>{n.payments} card {n.payments === 1 ? 'payment' : 'payments'}</div>
        </div>
      </section>

      {nothingYet && <p className="text-[13px] mt-3" style={{ color: 'var(--text-muted)' }} data-testid="pn-empty">No card payments yet. PadelTech earns its fee once clubs take payments through the app.</p>}

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-3">
        {tile(String(n.clubs.live), n.clubs.live === 1 ? 'club live' : 'clubs live', null, 'pn-clubs')}
        {tile(String(n.clubs.soon), 'coming soon', null, 'pn-soon')}
        {tile(n.players.toLocaleString('en-NZ'), 'active players', up(n.players, n.playersPrev), 'pn-players')}
        {tile(n.games.toLocaleString('en-NZ'), 'games played', up(n.games, n.gamesPrev), 'pn-games')}
        {tile(n.comeBackPct === null ? '–' : `${n.comeBackPct}%`, 'players come back', <span style={{ color: 'var(--text-muted)' }}>{period === '12m' ? 'played in both halves of the year' : `played again after ${n.compareLabel}`}</span>, 'pn-back')}
        {tile(n.avgPaymentCents === null ? '–' : money(n.avgPaymentCents, true), 'average payment', null, 'pn-avg')}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-3 mt-3 items-start">
        <section className="rounded-2xl p-4" style={card} data-testid="pn-chart">
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--text-subtle)' }}>What PadelTech earned · 6 months</div>
          <div className="flex items-end gap-2 mt-4" style={{ height: 180 }} role="img" aria-label={n.series.map(s => `${s.label} ${money(s.earnedCents)}`).join(', ')}>
            {n.series.map((s, i) => (
              <div key={s.month} className="flex-1 flex flex-col items-center justify-end h-full min-w-0">
                <div className="text-[11.5px] font-extrabold mb-1 whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{money(s.earnedCents)}</div>
                <div className="w-full rounded-[6px]" style={{ height: `${Math.max(3, (s.earnedCents / max) * 130)}px`, background: i === n.series.length - 1 ? '#d4f53c' : 'var(--brand-primary)' }} />
                <div className="text-[11.5px] font-bold mt-1.5" style={{ color: 'var(--text-muted)' }}>{s.label}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl p-4 min-w-0" style={card} data-testid="pn-clubs-table">
          <div className="text-[11px] font-extrabold uppercase" style={{ letterSpacing: '0.14em', color: 'var(--text-subtle)' }}>Clubs · {n.label}</div>
          {n.byClub.length === 0 ? <p className="text-[13px] mt-3" style={{ color: 'var(--text-muted)' }}>No clubs live or coming soon yet.</p> : (
            <div className="overflow-x-auto mt-2">
              <table className="w-full text-[13px]" style={{ color: 'var(--text-primary)' }}>
                <thead><tr className="text-[10.5px] uppercase" style={{ color: 'var(--text-subtle)', letterSpacing: '0.08em' }}>
                  <th className="text-left font-extrabold py-2">Club</th><th className="text-right font-extrabold">Money</th><th className="text-right font-extrabold">Earned</th><th className="hidden sm:table-cell text-right font-extrabold">Players</th>
                </tr></thead>
                <tbody>
                  {n.byClub.map(r => (
                    <tr key={r.slug} style={{ borderTop: '1px solid var(--border)' }} data-testid="pn-club-row">
                      <td className="py-2.5 pr-2"><span className="inline-flex items-center gap-2 min-w-0" title={STATE_WORD[r.state]}><span aria-hidden className="inline-block rounded-full shrink-0" style={{ width: 8, height: 8, background: STATE_DOT[r.state] }} /><span className="truncate">{r.name}</span></span></td>
                      <td className="text-right whitespace-nowrap">{money(r.paidCents)}</td>
                      <td className="text-right whitespace-nowrap font-extrabold" style={{ color: 'var(--lime-text)' }}>{money(r.feeCents)}</td>
                      <td className="hidden sm:table-cell text-right">{r.players}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex gap-3 mt-3 text-[11.5px] font-bold" style={{ color: 'var(--text-muted)' }}>
            {(['live', 'soon'] as const).map(s => <span key={s} className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block rounded-full" style={{ width: 8, height: 8, background: STATE_DOT[s] }} />{STATE_WORD[s]}</span>)}
          </div>
        </section>
      </div>
      <p className="text-[11.5px] mt-3" style={{ color: 'var(--text-subtle)' }}>Earned is PadelTech&apos;s fee on every card payment. Money is what players paid by card through the app, before refunds. Months are New Zealand time.</p>
    </div>
  )
}
