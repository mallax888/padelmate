// A row of overlapping player pictures, then a dashed circle for each open spot.
import Avatar from '@/components/ui/Avatar'
import { tint } from '@/lib/avatar-tint'

export type Face = { id: string; name: string | null; photo?: string | null }
export default function Faces({ people, open = 0, size = 34, max = 6, edge = 'var(--bg-surface)', onBlue = false }: { people: Face[]; open?: number; size?: number; max?: number; /** The colour behind them, drawn as a thin ring. */ edge?: string; onBlue?: boolean }) {
  const shown = people.slice(0, max), more = people.length - shown.length
  const gap = (i: number) => (i ? { marginLeft: -Math.round(size * 0.18) } : {})
  return (
    <span className="inline-flex items-center" data-testid="faces">
      {shown.map((p, i) => <span key={p.id} className="rounded-full inline-flex" title={p.name ?? undefined} style={{ boxShadow: `0 0 0 2px ${edge}`, ...gap(i) }}><Avatar name={p.name ?? '?'} photoUrl={p.photo} size={size} bg={tint(p.id)} /></span>)}
      {more > 0 && <span className="rounded-full inline-flex items-center justify-center font-extrabold" style={{ width: size, height: size, fontSize: size * 0.34, background: onBlue ? 'rgba(255,255,255,.2)' : 'var(--bg-raised)', color: onBlue ? '#fff' : 'var(--text-primary)', marginLeft: 4 }}>+{more}</span>}
      {Array.from({ length: Math.max(0, open) }, (_, i) => (
        <span key={`o${i}`} aria-hidden className="rounded-full inline-flex items-center justify-center font-bold" style={{ width: size, height: size, fontSize: size * 0.45, border: `1.5px dashed ${onBlue ? 'rgba(255,255,255,.7)' : 'var(--text-subtle)'}`, color: onBlue ? '#fff' : 'var(--text-muted)', marginLeft: 4 }}>+</span>
      ))}
    </span>
  )
}
