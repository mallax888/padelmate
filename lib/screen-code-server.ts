// Server-only: which tournament a 6-character screen code (typed on a TV at /tv) belongs to. Any tournament still
// being set up or played, whatever its date, or any from the last 30 days.
import { screenCode } from '@/lib/americano-live'

export async function findByScreenCode(db: any, code: string): Promise<string | null> {
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  const [running, recent] = await Promise.all([
    db.from('tournaments').select('id').in('status', ['draft', 'in_progress']).limit(2000),
    db.from('tournaments').select('id').gte('date', since).limit(2000),
  ])
  const ids = [...((running.data ?? []) as any[]), ...((recent.data ?? []) as any[])].map(t => t.id as string)
  return ids.find(id => screenCode(id) === code) ?? null
}
