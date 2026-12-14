'use client'

import { fmtClock } from '@/lib/clock'

export default function BoardFooterStrip({
  rangeLabel = 'This week',
  thisWeekCount,
  thisWeekTrend,
  peakTime,
  mostPopularCourtName,
  avgDurationLabel,
}: {
  // "This week" was hardcoded while the figures could describe a day or a
  // month, depending on the board's view.
  rangeLabel?: string
  thisWeekCount: number
  thisWeekTrend: number | null
  peakTime: string | null
  mostPopularCourtName: string | null
  avgDurationLabel: string | null
}) {
  const items = [
    { label: rangeLabel, value: `${thisWeekCount} ${thisWeekCount === 1 ? 'booking' : 'bookings'}`, trend: thisWeekTrend },
    { label: 'Peak time', value: peakTime ? fmtClock(peakTime) : '—', trend: null },
    { label: 'Most popular court', value: mostPopularCourtName ?? '—', trend: null },
    { label: 'Average game length', value: avgDurationLabel ?? '—', trend: null },
  ]

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {items.map(item => (
        <div key={item.label} className="flex items-baseline gap-2 rounded-full px-3.5 py-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <span className="text-xs" style={{ color: 'var(--text-subtle)' }}>{item.label}</span>
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{item.value}</span>
          {item.trend !== null && item.trend !== 0 && (
            <span className="text-[11px] font-bold" style={{ color: item.trend > 0 ? 'var(--brand-primary-text)' : item.trend < 0 ? 'var(--brand-crimson)' : 'var(--text-subtle)' }}>
              {item.trend > 0 ? '↑' : item.trend < 0 ? '↓' : '–'}{Math.abs(item.trend)}%
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
