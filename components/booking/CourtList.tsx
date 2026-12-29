'use client'
// The pieces of "tap a court beside a time", shared by the club's Move game and the player's Change booking.
import { localDateStr } from '@/lib/utils'

export const dayWords = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-NZ', { timeZone: 'UTC', ...o })
export const shortDay = (d: string) => `${dayWords(d, { weekday: 'short' })} ${dayWords(d, { day: 'numeric' })}`
export const plusDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return localDateStr(x) }
const tile = (name: string) => /(\d+)\s*$/.exec(name)?.[1] ?? name.replace(/^court\s+/i, '').slice(0, 3)

export function DayPills({ near, date, min, max, onPick, testId }: { near: string[]; date: string; min: string; max?: string; onPick: (d: string) => void; testId: string }) {
  const pill = 'rounded-full px-2.5 min-[350px]:px-3 text-[12.5px] font-extrabold inline-flex items-center justify-center whitespace-nowrap', other = !near.includes(date)
  const look = (on: boolean) => on ? { background: '#d4f53c', color: '#17240a', border: '1px solid #d4f53c' } : { background: 'transparent', color: 'var(--text-primary)', border: '1px solid var(--border)' }
  return (
    <div className="flex flex-wrap gap-1.5 min-[350px]:gap-2 mt-4">
      {near.map(d => <button key={d} type="button" aria-pressed={d === date} onClick={() => onPick(d)} data-testid={testId} className={pill} style={{ minHeight: 40, ...look(d === date) }}>{shortDay(d)}</button>)}
      {/* The phone's own calendar, under a pill that looks like the others. */}
      <label className={`${pill} relative overflow-hidden cursor-pointer focus-within:ring-2`} style={{ minHeight: 40, ...look(other) }}>
        {other ? `${shortDay(date)} ${dayWords(date, { month: 'short' })}` : 'More days'}
        <input type="date" aria-label="Another day" value={date} min={min} max={max} onChange={e => e.target.value && onPick(e.target.value)} onClick={e => { try { (e.currentTarget as any).showPicker?.() } catch { /* opens by itself on phones */ } }} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
      </label>
    </div>
  )
}

export function CourtTiles({ courts, at, free, picked, onPick, testId }: { courts: { id: string; name: string }[]; at: string; free: string[]; picked: string | null; onPick: (id: string) => void; testId: string }) {
  // Up to four courts on one line; more go on even lines, so a number is always in the same place.
  const cols = courts.length <= 4 ? courts.length : courts.length <= 8 ? Math.ceil(courts.length / 2) : 4
  return (
    <span className="shrink-0 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}>
      {courts.map(c => {
        const open = free.includes(c.id), on = picked === c.id
        return <button key={c.id} type="button" disabled={!open} aria-pressed={on} aria-label={`${c.name}, ${at}${open ? '' : ', taken'}`} onClick={() => onPick(c.id)} data-testid={testId}
          className="rounded-[12px] text-[16px] font-black w-10 min-[350px]:w-11 h-11" style={on ? { background: '#d4f53c', color: '#17240a' } : open ? { background: 'linear-gradient(165deg,#2f6fd6,#1d3f8d)', color: '#ffffff' } : { background: 'var(--bg-base)', color: 'var(--text-subtle)', textDecoration: 'line-through' }}>{tile(c.name)}</button>
      })}
    </span>
  )
}
