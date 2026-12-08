// Server side: top up the club list with clubs approved as new since this copy of the app was built (see the end of
// lib/venues.ts). Read at most every 30 seconds per server; called where a new club must be known straight away
// (the club lists players see, the team's pages and actions, and the root layout, which passes them to phones).
import { createAdminClient } from '@/lib/supabase-admin'
import { setNewClubs, type NewClub } from '@/lib/venues'

let readAt = 0
// null until the database has been read once: "don't know" is never passed on as "no new clubs".
let latest: NewClub[] | null = null
let reading: Promise<NewClub[] | null> | null = null

export async function syncClubs(o: { force?: boolean } = {}): Promise<NewClub[] | null> {
  if (!o.force && Date.now() - readAt < 30_000) return latest
  // Forced (a club was just added): a read already under way may have started before it, so wait, then read again.
  if (o.force && reading) await reading
  reading ??= (async () => {
    try {
      const { data, error } = await (createAdminClient() as any).from('new_clubs').select('slug, name, country, region, address, courts').order('created_at')
      if (!error) { latest = (data ?? []) as NewClub[]; setNewClubs(latest) }
      readAt = Date.now()
    } catch { /* keep what we have: the built-in list plus anything read before */ } finally { reading = null }
    return latest
  })()
  return reading
}
