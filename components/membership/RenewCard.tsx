// Home: one line in the last week of a paid plan, and for a week after it has ended (lib/plan-renewal.ts). Nothing else asks.
import Link from 'next/link'
import { formatPrice, type CurrencyCode } from '@/lib/currency'
import type { Renewal } from '@/lib/plan-renewal'

export default function RenewCard({ renewal: r, currency }: { renewal: Renewal; currency: CurrencyCode }) {
  const ended = r.state === 'ended', short = r.price === null ? 'See plans' : ended ? 'Get it back' : 'Renew'
  return (
    <Link href="/membership" data-testid="renew-card" data-state={r.state} className="flex items-center gap-3 rounded-[18px] px-3.5 py-3" style={{ minHeight: 68, background: 'var(--bg-surface)', border: '1px solid var(--lime-text)' }}>
      <span aria-hidden className="shrink-0 grid place-items-center rounded-[12px] text-white" style={{ width: 40, height: 40, background: 'linear-gradient(160deg,#3a78de,#1f4497)' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-snug" style={{ color: 'var(--text-primary)' }}>{r.plan} plan {ended ? 'ended' : `ends ${r.day}`}</span>
        <span className="block text-[12.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{ended ? 'Courts are back to full price' : r.saved !== null ? `It saved you ${formatPrice(r.saved, currency)} this month` : r.discount > 0 ? `${r.discount}% off courts until then` : 'Your perks run until then'}</span>
      </span>
      <span className="text-[14.5px] font-extrabold whitespace-nowrap shrink-0" style={{ color: 'var(--label-blue)' }}>{short} ›</span>
    </Link>
  )
}
