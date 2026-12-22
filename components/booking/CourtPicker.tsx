'use client'

import { whyNot } from '@/lib/why'
import { courtLayout, courtNumber, type ListedPosition } from '@/lib/court-pick'

// "Which court?" on Book a court. Any court first and already chosen, then one big tile for every court laid out the way
// the courts really sit at the club. A court someone else holds at that time is greyed out and cannot be tapped.
const FACE = 'linear-gradient(160deg, #2c5fc4, #1d3f8d)'

export type PickableCourt = { id: string; name: string }

export default function CourtPicker({ courts, listed, freeIds, priceLabel, timeLabel, pickedId, onPick, onContinue }: {
  courts: PickableCourt[]
  listed?: ListedPosition[] | null
  freeIds: Set<string>
  priceLabel: (courtId: string) => string
  timeLabel: string
  pickedId: string | null
  onPick: (courtId: string | null) => void
  onContinue: () => void
}) {
  const layout = courtLayout(courts, listed)
  const picked = pickedId ? courts.find(c => c.id === pickedId) ?? null : null
  const tight = layout.cols >= 3
  return (
    <div className="flex flex-col gap-3.5 animate-fade-in" data-testid="court-picker">
      <button type="button" onClick={() => onPick(null)} aria-pressed={!picked} data-testid="court-any"
        className="flex items-center gap-3.5 rounded-[20px] px-4 py-3 text-left"
        style={picked ? { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } : { background: 'var(--today-block-bg)', border: '1px solid transparent', color: 'var(--today-block-fg)', boxShadow: 'var(--today-block-shadow)' }}>
        <span className="flex items-center justify-center shrink-0 font-black text-[16px]" aria-hidden
          style={{ width: 48, height: 48, borderRadius: 15, background: FACE, color: '#ffffff', fontSize: 22 }}>A</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-extrabold">Any court</span>
          <span className="block text-[12.5px]" style={{ color: picked ? 'var(--text-muted)' : 'var(--today-block-fg)' }}>We pick a free one for you</span>
        </span>
        {!picked && <span className="text-[16px] font-extrabold shrink-0" aria-hidden>✓</span>}
      </button>

      <div className="grid gap-3" data-testid="court-grid" data-layout={layout.fromVenue ? 'venue' : 'order'}
        style={{ gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))` }}>
        {layout.cells.map(({ court, col, row }) => {
          const free = freeIds.has(court.id)
          const on = pickedId === court.id
          const num = courtNumber(court.name)
          const short = num !== null ? String(num) : court.name.slice(0, 1).toUpperCase()
          // "Court 1" only repeats the number in its tile: shown only when a court has a name of its own (Centre Court).
          const ownName = !(num !== null && /^court\s*\d+$/i.test(court.name.trim()))
          return (
            <button key={court.id} type="button" {...whyNot(!free && `${court.name} is already booked at that time`, () => onPick(court.id))} aria-pressed={on}
              data-testid={`court-tile-${num ?? court.name}`} data-court={court.name} data-free={free ? 'yes' : 'no'}
              className={`relative flex rounded-[20px] ${tight ? 'flex-col items-center justify-center text-center gap-1.5 p-2.5' : 'items-center gap-3 text-left p-3'}`}
              style={{
                gridColumn: col + 1, gridRow: row + 1, minHeight: tight ? 96 : 72,
                background: on ? 'var(--today-block-bg)' : 'var(--bg-surface)', color: on ? 'var(--today-block-fg)' : 'var(--text-primary)',
                border: on ? '1px solid transparent' : '1px solid var(--border)', boxShadow: on ? 'var(--today-block-shadow)' : 'none',
                opacity: free ? 1 : 0.42, cursor: free ? 'pointer' : 'not-allowed',
              }}>
              {/* The court number in its tile, with Free / Taken beside it; three or more across, stacked under it, so nothing is cut off on a phone. */}
              <span className="flex items-center justify-center font-black shrink-0" aria-hidden
                style={{ width: tight ? 40 : 48, height: tight ? 40 : 48, borderRadius: tight ? 12 : 14, background: !free ? 'var(--bg-raised)' : on ? FACE : '#ffffff', color: !free ? 'var(--text-subtle)' : on ? '#ffffff' : '#1d3f8d', fontSize: short.length > 2 ? 15 : tight ? 20 : 24, boxShadow: free ? '0 2px 0 rgba(0,0,0,0.2)' : 'none' }}>{short}</span>
              <span className={tight ? 'min-w-0 w-full' : 'min-w-0 flex-1'}>
                {ownName && <span className={`block font-extrabold truncate ${tight ? 'text-[13px]' : 'text-[15px]'}`}>{court.name}</span>}
                <span className={`block font-bold leading-tight ${ownName ? 'text-[12.5px]' : 'text-[14px]'}`} style={{ color: on ? 'var(--today-block-fg)' : 'var(--text-muted)' }}>
                  {free ? 'Free' : tight ? 'Taken' : `Taken at ${timeLabel}`}
                </span>
              </span>
              {on && <span className={`text-[16px] font-extrabold shrink-0 ${tight ? 'absolute top-2 right-3' : ''}`} aria-hidden>✓</span>}
            </button>
          )
        })}
      </div>

      <button type="button" onClick={onContinue} data-testid="court-continue" className="w-full rounded-2xl py-3.5 text-[16px] font-extrabold"
        style={{ background: '#d4f53c', color: '#17240a', minHeight: 52 }}>
        {picked ? `Continue with ${picked.name}` : 'Continue'}
      </button>
    </div>
  )
}
