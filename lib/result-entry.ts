// Sending a result, shared by "Who won?" on Home and on Record match (client-safe).
export type SetBoxes = { t1: string; t2: string }

// Who plays with whom: with four players, "Change teams" steps through the three ways to pair up. The first one is the
// player asking, always on side one.
export function pairings(ids: string[]): [string[], string[]][] {
  const [me, ...rest] = ids
  if (ids.length === 4 || ids.length === 3) return rest.map(partner => [[me, partner], rest.filter(x => x !== partner)])
  return [[[me], rest.slice(0, 1)]]
}

// The score boxes as numbers, empty sets left out. A set with one box empty is asked about, never taken as a nil.
export function readSets(sets: SetBoxes[]): { sets: { t1: number; t2: number }[] } | { error: string } {
  const half = sets.findIndex(s => (s.t1 === '') !== (s.t2 === ''))
  if (half >= 0) return { error: `Fill in both scores for set ${half + 1}, or leave it empty.` }
  return { sets: sets.filter(s => s.t1 !== '').map(s => ({ t1: Number(s.t1), t2: Number(s.t2) })) }
}
