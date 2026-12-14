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

// One player's finished games, with the club and the other people in each, for their badges.
export async function playerGameList(admin: any, userId: string, nowMs = Date.now()): Promise<{ date: string; start: string; venue: string; others: string[] }[]> {
  const today = new Date(nowMs + 14 * 3600000).toISOString().slice(0, 10)
  const sel = 'id, user_id, date, start_time, end_time, status, no_show_at, courts(venue_slug)'
  const [{ data: own }, { data: joined }] = await Promise.all([
    admin.from('bookings').select(sel).eq('user_id', userId).eq('status', 'confirmed').lte('date', today),
    admin.from('booking_splits').select('status, bookings!inner(' + sel + ')').eq('user_id', userId).eq('bookings.status', 'confirmed').lte('bookings.date', today),
  ])
  const byId = new Map<string, any>()
  for (const b of (own ?? []) as any[]) byId.set(b.id, b)
  for (const s of (joined ?? []) as any[]) if (s.status !== 'cancelled' && s.status !== 'declined' && s.bookings) byId.set(s.bookings.id, s.bookings)
  const done = Array.from(byId.values()).filter(b => !b.no_show_at && b.courts?.venue_slug
    && venueInstant(b.date, String(b.end_time).slice(0, 8), timezoneForVenueSlug(b.courts.venue_slug)).getTime() <= nowMs)
  const ids = done.map(b => b.id)
  const { data: splits } = ids.length ? await admin.from('booking_splits').select('booking_id, user_id, status').in('booking_id', ids).not('user_id', 'is', null) : { data: [] }
  const people = new Map<string, Set<string>>()
  for (const b of done) people.set(b.id, new Set(b.user_id ? [b.user_id] : []))
  for (const s of (splits ?? []) as any[]) if (s.status !== 'cancelled' && s.status !== 'declined') people.get(s.booking_id)?.add(s.user_id)
  return done.map(b => ({ date: b.date, start: String(b.start_time).slice(0, 5), venue: b.courts.venue_slug, others: Array.from(people.get(b.id) ?? []).filter(id => id !== userId) }))
}
