'use client'
// All clubs (leaderboard A1): one blue card with the week's total, then every club ranked by money,
// each with how full it was, its games and the change on last week. Tap a club to open it.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { formatPrice } from '@/lib/currency'
import type { Ranked } from '@/lib/multi-club'
import { BigFigure, BlueCard, Note, PageHead, QuietLink, Rows, Section, blueWords } from '@/components/ui/PageParts'
import { ClubDot, clubShort } from '@/components/club/ClubSwitcher'

type Row = Ranked & { top: boolean }
const money = (n: number, cur: string) => formatPrice(n, cur.toLowerCase() as any)

export default function ClubLeaderboard({ ranked, totals, pending }: { ranked: Row[]; totals: { currency: string; money: number; change: number | null }[]; pending: { id: string; name: string; city: string }[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const open = async (slug: string) => {
    setBusy(slug)
    const res = await fetch('/api/club/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: slug }) }).catch(() => null)
    if (!res?.ok) { setBusy(null); toast.error('Could not open that club. Try again.'); return }
    router.push('/admin/money'); router.refresh()
  }
  const change = (pct: number | null, of = '') => (pct === null ? null : pct === 0 ? `The same${of && ` as ${of}`}` : `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'}${of && ` than ${of}`}`)
  return (
    <div className="w-full" data-testid="all-clubs">
      <PageHead title="All clubs" sub={`${ranked.length} ${ranked.length === 1 ? 'club' : 'clubs'}${pending.length ? `, ${pending.length} waiting` : ''}`} right={<QuietLink href="/admin/clubs/add" testId="all-clubs-add">Add a club</QuietLink>} />
      {/* One blue card; clubs in different countries keep their own money, side by side. */}
      <BlueCard testId="all-clubs-total">
        <p className="text-[13.5px] font-bold" style={blueWords}>Taken this week so far</p>
        <div className="flex flex-wrap gap-x-10 gap-y-3">
          {totals.map(t => (
            <div key={t.currency}>
              <BigFigure>{money(t.money, t.currency)}</BigFigure>
              {t.change !== null && <p className="text-[14px] font-semibold mt-1.5" style={blueWords}>{change(t.change, 'the same days last week')}</p>}
            </div>
          ))}
        </div>
      </BlueCard>
      <Section title="Most money first">
        <Rows>
          {ranked.map((r, i) => (
            <button key={r.slug} type="button" onClick={() => open(r.slug)} disabled={!!busy} data-testid="rank-row" data-slug={r.slug} className="w-full flex items-center gap-3 px-3.5 sm:px-4 py-3 text-left disabled:opacity-70" style={{ minHeight: 66 }}>
              <span className="price-figure text-[15px] w-3.5 text-center shrink-0" style={{ color: 'var(--text-muted)' }}>{i + 1}</span>
              <ClubDot slug={r.slug} name={r.name} size={38} />
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold truncate" style={{ color: 'var(--text-primary)' }}>{clubShort(r.name)}</span><span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{r.full !== null ? `${r.full}% full, ` : ''}{r.games} {r.games === 1 ? 'game' : 'games'}</span></span>
              <span className="text-right shrink-0"><span className="block price-figure text-[16px]" style={{ color: 'var(--text-primary)' }}>{busy === r.slug ? '…' : money(r.money, r.currency)}</span>{r.change !== null && <span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{change(r.change)}</span>}</span>
              <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: 'var(--text-subtle)' }}>›</span>
            </button>
          ))}
          {pending.map(p => (
            <div key={p.id} className="flex items-center gap-3 px-3.5 sm:px-4 py-3" data-testid="rank-pending" style={{ minHeight: 66 }}>
              <span className="w-3.5 shrink-0" /><span aria-hidden className="shrink-0 rounded-full" style={{ width: 38, height: 38, border: '1.5px dashed var(--text-subtle)' }} />
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>{p.name}</span><span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{p.city}, waiting for PadelTech to approve</span></span>
            </div>
          ))}
        </Rows>
      </Section>
      <Note>Money in from bookings. Tap a club to open it; prices, settings and payouts are changed one club at a time.</Note>
    </div>
  )
}
