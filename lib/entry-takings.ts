// Paid tournament and league entry fees at a club, by the club's own day. Numbers and Money both add up from here, so
// the two pages can't count different things.
import { allRows } from '@/lib/paged'
import { venueClock } from '@/lib/today'

export type EntryPaid = { date: string; amount: number }
const dayBefore = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) - 86400000).toISOString().slice(0, 10)

/** Every entry fee paid from `from` (a club date) on. */
export async function entryTakings(admin: any, slug: string, from: string): Promise<EntryPaid[]> {
  const out: EntryPaid[] = [], since = `${dayBefore(from)}T00:00:00Z` // a day early: the club's day starts before or after UTC's
  const add = (at: string | null, amount: number) => {
    if (!at || !(amount > 0)) return
    const date = venueClock(slug, Date.parse(at)).date
    if (date >= from) out.push({ date, amount })
  }
  // 'left' with a payment on it: they dropped out after the refund time, so the club kept the fee.
  try {
    const { data, error } = await allRows(admin.from('tournament_entries').select('id, amount_cents, paid_at, tournaments!inner(venue_slug)').eq('tournaments.venue_slug', slug).in('status', ['paid', 'left']).gte('paid_at', since))
    if (!error) for (const r of (data ?? []) as any[]) add(r.paid_at, Number(r.amount_cents || 0) / 100)
  } catch { /* none */ }
  try {
    const { data, error } = await allRows(admin.from('league_teams').select('id, created_at, leagues!inner(venue_slug, entry_cents)').eq('leagues.venue_slug', slug).eq('status', 'paid').gte('created_at', since))
    if (!error) for (const r of (data ?? []) as any[]) add(r.created_at, Number(r.leagues?.entry_cents || 0) / 100)
  } catch { /* none */ }
  return out
}
