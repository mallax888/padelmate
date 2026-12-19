'use client'
// All clubs (leaderboard A1): one big total for the week, then every club ranked by money, the top club marked in lime,
// each with how full it was, its games and the change on last week. Tap a club to open it.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { formatPrice } from '@/lib/currency'
import type { Ranked } from '@/lib/multi-club'
import { ClubDot, clubShort } from '@/components/club/ClubSwitcher'

type Row = Ranked & { top: boolean }
const money = (n: number, cur: string) => formatPrice(n, cur.toLowerCase() as any).replace(/\.00$/, '')

export default function ClubLeaderboard({ ranked, totals, pending }: { ranked: Row[]; totals: { currency: string; money: number; change: number | null }[]; pending: { id: string; name: string; city: string }[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const open = async (slug: string) => {
    setBusy(slug)
    const res = await fetch('/api/club/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ venueSlug: slug }) }).catch(() => null)
    if (!res?.ok) { setBusy(null); toast.error('Could not open that club. Try again.'); return }
    router.push('/admin/money'); router.refresh()
  }
  return (
    <div className="max-w-[720px]" data-testid="all-clubs">
      <div className="text-[13px] font-bold" style={{ color: 'var(--text-muted)' }}>All clubs · this week</div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-1 mt-0.5" data-testid="all-clubs-total">
        {totals.map(t => (
          <div key={t.currency} className="flex items-end gap-3">
            <span className="text-[40px] font-black leading-none" style={{ letterSpacing: '-0.04em', color: 'var(--text-primary)' }}>{money(t.money, t.currency)}</span>
            {t.change !== null && <Change pct={t.change} />}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2.5 mt-5">
        {ranked.map((r, i) => (
          <button key={r.slug} type="button" onClick={() => open(r.slug)} disabled={!!busy} data-testid="rank-row" data-slug={r.slug}
            className="w-full flex items-center gap-3 rounded-[20px] px-4 py-3.5 text-left transition-opacity disabled:opacity-70"
            style={r.top
              ? { background: 'linear-gradient(160deg, rgba(212,245,60,.16), rgba(212,245,60,.03))', border: '1.5px solid rgba(160,190,20,.55)' }
              : { background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
            <span className="text-[22px] font-black w-6 text-center shrink-0" style={{ color: r.top ? 'var(--lime-tag)' : 'var(--text-subtle)' }}>{i + 1}</span>
            <ClubDot slug={r.slug} name={r.name} size={40} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 flex-wrap">
                <b className="text-[16px] truncate" style={{ color: 'var(--text-primary)' }}>{clubShort(r.name)}</b>
                {r.top && <span data-testid="top-club" className="text-[11px] font-black rounded-full px-2 py-0.5" style={{ background: '#d4f53c', color: '#14181d' }}>Top club</span>}
              </span>
              <span className="block text-[12.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{r.full !== null ? `${r.full}% full · ` : ''}{r.games} {r.games === 1 ? 'game' : 'games'}</span>
            </span>
            <span className="text-right shrink-0">
              <span className="block text-[18px] font-black" style={{ color: 'var(--text-primary)' }}>{busy === r.slug ? '…' : money(r.money, r.currency)}</span>
              {r.change !== null && <Change pct={r.change} small />}
            </span>
          </button>
        ))}
        {pending.map(p => (
          <div key={p.id} className="flex items-center gap-3 rounded-[20px] px-4 py-3.5" data-testid="rank-pending" style={{ background: 'var(--bg-surface)', border: '1px dashed var(--border-strong, var(--border))', opacity: 0.7 }}>
            <span className="w-6 shrink-0" />
            <span aria-hidden className="shrink-0 rounded-full" style={{ width: 40, height: 40, border: '1.5px dashed var(--border-strong, var(--border))' }} />
            <span className="min-w-0 flex-1"><b className="text-[16px]" style={{ color: 'var(--text-primary)' }}>{p.name}</b><span className="block text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{p.city} · waiting for PadelTech to approve</span></span>
            <span className="text-[11px] font-black rounded-full px-2 py-0.5" style={{ background: 'rgba(242,140,56,.18)', color: 'var(--busy-amber)' }}>Pending</span>
          </div>
        ))}
      </div>
      <Link href="/admin/clubs/add" className="inline-flex items-center gap-2 mt-4 text-[14px] font-extrabold" style={{ color: 'var(--brand-primary-text)' }} data-testid="all-clubs-add">+ Add another club</Link>
      <p className="note-under mt-3">Money in from bookings, this week so far against the same days last week. Prices, settings and payouts are changed one club at a time.</p>
    </div>
  )
}

function Change({ pct, small = false }: { pct: number; small?: boolean }) {
  const up = pct >= 0
  return (
    <span className={`inline-block font-black ${small ? 'text-[12px] mt-0.5' : 'text-[13px] rounded-full px-2.5 py-1 mb-1'}`}
      style={{ color: up ? 'var(--lime-tag)' : 'var(--busy-amber)', ...(small ? {} : { background: up ? 'rgba(212,245,60,.16)' : 'rgba(242,140,56,.16)' }) }}>
      {up ? '▲' : '▼'} {Math.abs(pct)}%{small ? '' : ' on last week'}
    </span>
  )
}
