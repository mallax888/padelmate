import type { TableRow } from '@/lib/tournament-view'
import { ListHead, RankTile } from '@/components/ui/BoardBits'

// A league table: win 3 points, draw 1. Pairs that go through to the knockout say so.
export default function StandingsTable({ title, rows, testId }: { title?: string; rows: TableRow[]; testId?: string }) {
  const cols = { display: 'grid', gridTemplateColumns: '30px minmax(0,1fr) 22px 22px 22px 22px 32px 30px', gap: 5, alignItems: 'center' } as const
  return (
    <div data-testid={testId}>
      {title && <ListHead>{title}</ListHead>}
      <div className="rounded-[18px] overflow-hidden tabular-nums" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <div className="px-3 py-2 text-[11.5px] font-bold text-center" style={{ ...cols, color: 'var(--text-muted)' }} aria-hidden>
          <span /><span className="text-left">Pair</span><span>P</span><span>W</span><span>D</span><span>L</span><span>+/−</span><span>Pts</span>
        </div>
        {rows.map((r, i) => (
          <div key={r.id} className="px-3 text-center text-[13.5px]" data-testid="table-row" style={{ ...cols, minHeight: 50, borderTop: '1px solid var(--border)', color: 'var(--text-primary)' }}>
            <RankTile rank={r.rank || i + 1} size={28} medals={r.played > 0} />
            <span className="text-left text-[14px] font-bold leading-tight py-1.5">{r.name.replace(' & ', ' and ')}{r.qualifies && <span className="block text-[11.5px] font-bold" style={{ color: 'var(--go-text)' }}>Goes through</span>}</span>
            <span>{r.played}</span><span>{r.won}</span><span>{r.drawn}</span><span>{r.lost}</span><span>{r.diff > 0 ? `+${r.diff}` : r.diff}</span><b className="text-[15.5px]">{r.points}</b>
          </div>
        ))}
      </div>
      <p className="text-[12.5px] mt-2 px-1" style={{ color: 'var(--text-muted)' }}>P played, W won, D drawn, L lost</p>
    </div>
  )
}
