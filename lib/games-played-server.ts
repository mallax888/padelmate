// Server-only: how many games each player has played, at any club. A game counts once it has finished: a confirmed
// booking the player made or joined (not a no-show), whose end time has passed at its club.
import { timezoneForVenueSlug, venueInstant } from '@/lib/timezone'

export async function gamesPlayed(admin: any, userIds: string[], nowMs = Date.now()): Promise<Map<string, number>> {
  const out = new Map<string, number>(userIds.map(id => [id, 0]))
  if (!userIds.length) return out
  const today = new Date(nowMs + 14 * 3600000).toISOString().slice(0, 10) // the latest "today" of any club (NZ is ahead)
  const sel = 'id, user_id, date, end_time, status, no_show_at, courts(venue_slug)'
  const [{ data: own }, { data: splits }] = await Promise.all([
    admin.from('bookings').select(sel).in('user_id', userIds).eq('status', 'confirmed').lte('date', today),
    admin.from('booking_splits').select('user_id, status, bookings!inner(' + sel + ')').in('user_id', userIds).eq('bookings.status', 'confirmed').lte('bookings.date', today),
  ])
  const done = (b: any) => !b?.no_show_at && b?.courts?.venue_slug
    && venueInstant(b.date, String(b.end_time).slice(0, 8), timezoneForVenueSlug(b.courts.venue_slug)).getTime() <= nowMs
  const seen = new Set<string>()
  const count = (userId: string, b: any) => {
    const k = `${userId}|${b.id}`
    if (seen.has(k) || !done(b)) return
    seen.add(k); out.set(userId, (out.get(userId) ?? 0) + 1)
  }
  for (const b of (own ?? []) as any[]) count(b.user_id, b)
  for (const s of (splits ?? []) as any[]) if (s.status !== 'cancelled' && s.status !== 'declined') count(s.user_id, s.bookings)
  return out
}
