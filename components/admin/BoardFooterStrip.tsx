'use client'

import { fmtClock } from '@/lib/clock'

export default function BoardFooterStrip({
  rangeLabel = 'This week',
  trend,
  peakTime,
  mostPopularCourtName,
  avgDurationLabel,
}: {
  // "This week" was hardcoded while the figures could describe a day or a
  // month, depending on the board's view.
  rangeLabel?: string
  trend: number | null // against the week or month before
  peakTime: string | null
  mostPopularCourtName: string | null
  avgDurationLabel: string | null
}) {
  const items = [
    ...(trend ? [{ label: rangeLabel, value: `${trend > 0 ? 'Up' : 'Down'} ${Math.abs(trend)}% on the ${/month/i.test(rangeLabel) ? 'month' : 'week'} before` }] : []),
    { label: 'Peak time', value: peakTime ? fmtClock(peakTime) : '—' },
    { label: 'Most popular court', value: mostPopularCourtName ?? '—' },
    { label: 'Average game length', value: avgDurationLabel ?? '—' },
  ]

  return (
    <div className="flex flex-wrap items-center gap-2">
      {items.map(item => (
        <div key={item.label} className="flex items-baseline gap-2 rounded-full px-3.5 py-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>{item.label}</span>
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{item.value}</span>
        </div>
      ))}
    </div>
  )
}
