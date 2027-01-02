'use client'
// Your games on a small month: a blue day has a game (tap it to go to that game), a lime ring is today.
import { usePlace } from '@/lib/use-place'

const HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const at = (d: string) => new Date(d + 'T12:00:00Z')
const word = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-NZ', { timeZone: 'UTC', ...o }).format(at(d))
const step = (month: string, n: number) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1, 12)).toISOString().slice(0, 7) }

export default function MonthOfGames({ days, today, onPick }: { /** Every day with a game (yyyy-mm-dd). */ days: string[]; today: string; onPick: (day: string) => void }) {
  const has = new Set(days), sorted = Array.from(has).sort()
  const now = today.slice(0, 7), next = sorted.find(d => d >= today)
  // Opens on this month, or on the month of your next game when there's nothing left in this one.
  const [month, setMonth] = usePlace<string>('month', next ? next.slice(0, 7) : now)
  const from = [sorted[0]?.slice(0, 7) ?? now, now].sort()[0], to = [sorted[sorted.length - 1]?.slice(0, 7) ?? now, now].sort()[1]
  const first = `${month}-01`, blanks = (at(first).getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const arrow = (n: number, can: boolean) => (
    <button type="button" aria-label={n < 0 ? 'Month before' : 'Month after'} aria-disabled={!can} onClick={() => can && setMonth(step(month, n))} className="grid place-items-center rounded-full" style={{ width: 36, height: 36, color: 'var(--text-primary)', opacity: can ? 1 : 0.25 }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={n < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>
    </button>
  )
  return (
    <div className="rounded-[22px] p-4" data-testid="month-of-games" data-month={month} style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)' }}>
      <div className="flex items-center justify-between pl-1.5 mb-2">
        <span className="text-[16.5px] font-black" style={{ color: 'var(--text-primary)' }}>{word(first, { month: 'long' })}{month.slice(0, 4) !== now.slice(0, 4) ? ` ${month.slice(0, 4)}` : ''}</span>
        {(from !== to) && <span className="flex">{arrow(-1, month > from)}{arrow(1, month < to)}</span>}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {HEAD.map((h, i) => <span key={i} aria-hidden className="text-[11px] font-extrabold pb-1" style={{ color: 'var(--text-muted)' }}>{h}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, '0')}`, on = has.has(d), ring = d === today ? { boxShadow: 'inset 0 0 0 2px var(--lime-text)' } : {}
          const look = { height: 36, fontSize: 13.5, ...ring }
          return on ? (
            <button key={d} type="button" data-testid="game-day" data-date={d} onClick={() => onPick(d)} aria-label={`Your game on ${word(d, { weekday: 'long', day: 'numeric', month: 'long' })}`} className="rounded-[11px] font-black" style={{ ...look, background: 'linear-gradient(160deg, #3a73dc, #1d3f8d)', color: '#fff', opacity: d < today ? 0.55 : 1 }}>{i + 1}</button>
          ) : <span key={d} className="rounded-[11px] font-bold grid place-items-center" style={{ ...look, color: 'var(--text-muted)' }}>{i + 1}</span>
        })}
      </div>
    </div>
  )
}
