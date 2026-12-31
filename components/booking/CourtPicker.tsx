'use client'

import { whyNot } from '@/lib/why'
import Glyph from '@/components/ui/Glyph'
import { courtNumber } from '@/lib/court-pick'

// "Which court?" on Book a court: rows like "How long?". Any court first, then every court in number order. A tap picks it
// and goes straight on. A court someone else holds at that time is greyed out and says why.
const FACE = 'linear-gradient(160deg, #3a78de, #1f4497)', PICKED = 'linear-gradient(120deg, #2f6fd6, #1f4a9c)'

export type PickableCourt = { id: string; name: string; type?: string | null }

function Row({ tile, name, sub, right, on, free = true, first, testId, data, onClick, why }: {
  tile: React.ReactNode; name: string; sub?: string | null; right?: string; on: boolean; free?: boolean; first?: boolean
  testId: string; data?: Record<string, string>; onClick: () => void; why?: string | false
}) {
  return (
    <button type="button" {...whyNot(why, onClick)} aria-pressed={on} data-testid={testId} {...data}
      className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left"
      style={{ minHeight: 72, borderTop: first ? undefined : '1px solid var(--border)', background: on ? PICKED : undefined, color: on ? '#ffffff' : free ? 'var(--text-primary)' : 'var(--text-subtle)', cursor: free ? 'pointer' : 'not-allowed' }}>
      <span aria-hidden className="shrink-0 grid place-items-center rounded-[14px] font-black" style={{ width: 50, height: 50, fontSize: 21, ...(on ? { background: 'rgba(255,255,255,.18)', color: '#ffffff' } : free ? { background: FACE, color: '#ffffff' } : { background: 'var(--bg-raised)', color: 'var(--text-subtle)' }) }}>{tile}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px] font-extrabold leading-tight">{name}</span>
        {sub && <span className="block text-[12.5px] mt-0.5" style={{ color: on ? '#dbe7fb' : free ? 'var(--text-muted)' : 'var(--text-subtle)' }}>{sub}</span>}
      </span>
      {right && <span className="shrink-0 text-[13.5px] font-extrabold" style={{ color: on ? '#ffffff' : free ? 'var(--go-text)' : 'var(--text-subtle)' }}>{right}</span>}
      <span aria-hidden className="text-[20px] leading-none shrink-0" style={{ color: on ? '#dbe7fb' : 'var(--text-subtle)', visibility: free ? 'visible' : 'hidden' }}>›</span>
    </button>
  )
}

export default function CourtPicker({ courts, freeIds, timeLabel, pickedId, answered, onPick }: {
  courts: PickableCourt[]
  freeIds: Set<string>
  timeLabel: string
  pickedId: string | null
  /** They have been here before: what they chose then is lit. */ answered: boolean
  onPick: (courtId: string | null) => void
}) {
  return (
    <div className="rounded-[20px] overflow-hidden animate-fade-in" data-testid="court-picker" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
      <Row first tile={<Glyph name="grid" />} name="Any court" sub="We pick a free one for you" on={answered && !pickedId} testId="court-any" onClick={() => onPick(null)} />
      {courts.map(court => {
        const free = freeIds.has(court.id), num = courtNumber(court.name)
        return (
          <Row key={court.id} tile={num ?? court.name.slice(0, 1).toUpperCase()} name={court.name} sub={court.type} right={free ? 'Free' : 'Booked'}
            on={free && pickedId === court.id} free={free} why={!free && `${court.name} is already booked at ${timeLabel}`}
            testId={`court-tile-${num ?? court.name}`} data={{ 'data-court': court.name, 'data-free': free ? 'yes' : 'no' }} onClick={() => onPick(court.id)} />
        )
      })}
    </div>
  )
}
