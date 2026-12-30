'use client'

import { whyNot } from '@/lib/why'
import Glyph from '@/components/ui/Glyph'
import { courtLayout, courtNumber, type ListedPosition } from '@/lib/court-pick'

// "Which court?" on Book a court. Any court first and already chosen, then a tile for every court: up to four in one row,
// more laid out the way they really sit at the club. A court someone else holds at that time is greyed out.
const FACE = 'linear-gradient(160deg, #3a78de, #1f4497)', PICKED = 'linear-gradient(120deg, #2f6fd6, #1f4a9c)'
const Check = () => <svg aria-hidden width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>

export type PickableCourt = { id: string; name: string; type?: string | null }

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
  const sat = courtLayout(courts, listed)
  const layout = courts.length <= 4 ? { ...sat, cols: courts.length, cells: sat.cells.map((c, i) => ({ ...c, col: i, row: 0 })) } : sat
  // The kind of court is worth a word only where the courts differ.
  const kinds = new Set(courts.map(c => c.type ?? '')).size > 1
  const picked = pickedId ? courts.find(c => c.id === pickedId) ?? null : null
  return (
    <div className="flex flex-col gap-2.5 animate-fade-in" data-testid="court-picker">
      <button type="button" onClick={() => onPick(null)} aria-pressed={!picked} data-testid="court-any"
        className="flex items-center gap-3 rounded-[20px] px-3.5 py-3 text-left"
        style={picked ? { background: 'var(--bg-surface)', border: '1px solid var(--border)', color: 'var(--text-primary)' } : { background: PICKED, border: '1px solid transparent', color: '#ffffff' }}>
        <span aria-hidden className="shrink-0 grid place-items-center rounded-[13px] text-[21px]" style={{ width: 42, height: 42, background: picked ? 'var(--bg-raised)' : 'rgba(255,255,255,.18)' }}><Glyph name="grid" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15.5px] font-extrabold leading-tight">Any court</span>
          <span className="block text-[12.5px] mt-0.5" style={{ color: picked ? 'var(--text-muted)' : '#dbe7fb' }}>We pick a free one for you</span>
        </span>
        {!picked && <Check />}
      </button>

      <div className="grid gap-2" data-testid="court-grid" data-layout={layout.fromVenue ? 'venue' : 'order'}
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
              className="relative flex flex-col items-center text-center rounded-[16px] px-0.5 pt-2.5 pb-2"
              style={{
                gridColumn: col + 1, gridRow: row + 1, background: on ? PICKED : free ? 'var(--bg-surface)' : 'transparent', color: on ? '#ffffff' : 'var(--text-primary)',
                border: on ? '1px solid transparent' : `1px ${free ? 'solid' : 'dashed'} var(--border)`, cursor: free ? 'pointer' : 'not-allowed',
              }}>
              <span aria-hidden className="grid place-items-center font-black shrink-0 rounded-[13px]" style={{ width: 44, height: 44, fontSize: short.length > 2 ? 15 : 20, ...(on ? { background: '#ffffff', color: '#1d3f8d' } : free ? { background: FACE, color: '#ffffff' } : { background: 'var(--bg-raised)', color: 'var(--text-subtle)' }) }}>{short}</span>
              {ownName && <span className="block w-full text-[12.5px] font-extrabold leading-tight mt-1.5">{court.name}</span>}
              <span className="block text-[11px] font-bold leading-tight mt-1.5 whitespace-nowrap" style={{ letterSpacing: '-0.01em', color: on ? '#dbe7fb' : free ? 'var(--text-muted)' : 'var(--text-subtle)' }}>{!free ? 'Taken' : kinds && court.type ? court.type : 'Free'}</span>
              <span className="sr-only">{free ? '' : ` at ${timeLabel}`}</span>
            </button>
          )
        })}
      </div>

      <button type="button" onClick={onContinue} data-testid="court-continue" className="btn-main">
        {picked ? `Continue with ${picked.name}` : 'Continue'}
      </button>
    </div>
  )
}
