// How busy, in blue: muted to strong, the same in light and dark mode (never near-white), and on every "how full" chart (Numbers, Busy times,
// the Monthly report). Measured against the club's own busiest time, so a quiet month still shows when people play. A time
// with no games is plain grey; a closed one is see-through.
export const BUSY_BLUES = [['#8097bd', '#0b1626'], ['#5f8bd6', '#0b1626'], ['#3b82f6', '#0b1626'], ['#1d5fe0', '#ffffff']] as const
export const NO_GAMES = 'color-mix(in srgb, var(--text-subtle) 20%, var(--bg-surface))'
/** Left to right in a chart's key, from Quiet to Busiest. */
export const BUSY_KEY = [NO_GAMES, ...BUSY_BLUES.map(b => b[0])]

export const busiestOf = (cells: (number | null)[][]): number => Math.max(0, ...cells.flat().map(v => v ?? 0))

/** The square's colour, and the colour for words on it. `most` is the busiest time on the same chart. */
export function busyLook(v: number | null, most: number): { background: string; color?: string } {
  if (v == null) return { background: 'transparent' }
  if (v <= 0 || most <= 0) return { background: NO_GAMES }
  const [background, color] = BUSY_BLUES[Math.min(3, Math.ceil(v / most * 4) - 1)]
  return { background, color }
}
