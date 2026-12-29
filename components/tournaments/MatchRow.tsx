import { NumTile } from '@/components/ui/BoardBits'

export type MatchRowData = {
  id: string; court: string; side1: string; side2: string; later: boolean
  score1: number | null; score2: number | null; done: boolean; /** A score that's still moving. */ live: boolean
}

export const courtNumber = (court: string): string | null => /^Court\s+(\d+)$/i.exec(court.trim())?.[1] ?? null

// One match in a list: the court, both sides, and the score, a Score button, or what it's waiting for.
export default function MatchRow({ m, onScore, onEdit }: { m: MatchRowData; onScore?: () => void; onEdit?: () => void }) {
  const n = courtNumber(m.court)
  const show = m.done || m.live
  const up = (x: number | null, y: number | null) => show && (x ?? 0) > (y ?? 0)
  const w1 = up(m.score1, m.score2), w2 = up(m.score2, m.score1), level = show && !w1 && !w2
  const name = (t: string, lead: boolean) => <span className="block text-[15px] leading-snug" style={{ color: show && !lead && !level ? 'var(--text-muted)' : 'var(--text-primary)', fontWeight: lead || !show || level ? 800 : 600 }}>{t}</span>
  const score = (v: number | null, lead: boolean, k: 1 | 2) => <span className="block text-[16px] font-black leading-snug tabular-nums" style={{ color: lead ? 'var(--go-text)' : level ? 'var(--text-primary)' : 'var(--text-muted)' }} data-testid={`score-${k}`}>{v ?? 0}</span>
  return (
    <div id={`m-${m.id}`} className="flex items-center gap-3 px-3.5 py-3 scroll-mt-24" data-testid="match-card">
      {n ? <NumTile top="COURT" big={n} size={46} /> : <span aria-hidden className="shrink-0 grid place-items-center text-center text-white text-[9.5px] font-extrabold leading-tight px-1" style={{ width: 46, height: 46, borderRadius: 14, background: 'linear-gradient(160deg, #2c5fc4, #1d3f8d)' }}>{m.court}</span>}
      <span className="flex-1 min-w-0">
        {name(m.side1, w1)}{name(m.side2, w2)}
        {m.later && !m.done && <span className="block text-[12px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Plays second on this court</span>}
        {onEdit && <button type="button" onClick={onEdit} className="text-[13px] font-extrabold -my-1.5" style={{ minHeight: 40, color: 'var(--label-blue)' }} data-testid="edit-score">Edit score</button>}
      </span>
      {show && <span className="shrink-0 text-right">{score(m.score1, w1, 1)}{score(m.score2, w2, 2)}</span>}
      {onScore
        ? <button type="button" onClick={onScore} className="shrink-0 rounded-[13px] px-4 text-[14px] font-extrabold" style={{ minHeight: 44, background: '#d4f53c', color: '#17240a' }} data-testid="score-open">Score</button>
        : !show && <span className="shrink-0 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>Not started</span>}
    </div>
  )
}
